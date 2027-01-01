"use client";

import { useRef, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { DOC_BUCKET, DOC_KATEGORIEN, DOC_MAX_BYTES, docPath, type Doc } from "@/lib/documents/types";

const field =
  "w-full rounded-xl border border-[var(--hairline)] bg-[var(--bg)] p-2.5 text-[16px] outline-none focus:border-[var(--copper)]";
const ghost = "rounded-lg border border-[var(--hairline)] px-3 py-2 text-[12.5px] font-semibold text-[var(--text-dim)]";

const dateFmt = new Intl.DateTimeFormat("de-DE", { day: "2-digit", month: "2-digit", year: "numeric", timeZone: "Europe/Berlin" });
const sizeFmt = new Intl.NumberFormat("de-DE", { maximumFractionDigits: 1 });
const size = (b: number) => (b < 1024 * 1024 ? `${Math.max(1, Math.round(b / 1024))} KB` : `${sizeFmt.format(b / 1024 / 1024)} MB`);

function icon(d: Doc) {
  if (d.mime?.startsWith("image/")) return "🖼";
  if (d.mime === "application/pdf") return "📕";
  return "📄";
}

export default function DocumentBoard({ userId, docs }: { userId: string; docs: Doc[] }) {
  const router = useRouter();
  const fileRef = useRef<HTMLInputElement>(null);
  const [query, setQuery] = useState("");
  const [alt, setAlt] = useState(false);
  const [filter, setFilter] = useState<string | null>(null);
  const [editId, setEditId] = useState<string | null>(null);
  const [progress, setProgress] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [errors, setErrors] = useState<string[]>([]);

  const inTab = docs.filter((d) => d.alt === alt);
  const used = DOC_KATEGORIEN.filter((k) => inTab.some((d) => d.kategorie === k));
  // Der Filter verfällt von selbst, wenn sein letztes Dokument weg ist
  const active = used.find((k) => k === filter) ?? null;
  const q = query.trim().toLowerCase();
  const matches = (d: Doc) => !q || `${d.name} ${d.datei} ${d.kategorie}`.toLowerCase().includes(q);
  const shown = inTab.filter((d) => (!active || d.kategorie === active) && matches(d));
  const elsewhere = q ? docs.filter((d) => d.alt !== alt && matches(d)).length : 0;

  function openTab(next: boolean) {
    setAlt(next);
    setFilter(null);
    setEditId(null);
  }

  async function upload(files: File[]) {
    const supabase = createClient();
    const failed: string[] = [];
    let lastId: string | null = null;
    setErrors([]);
    for (const [i, file] of files.entries()) {
      setProgress(files.length > 1 ? `Lade ${i + 1} von ${files.length} hoch…` : "Lade hoch…");
      if (!file.size || file.size > DOC_MAX_BYTES) {
        failed.push(`${file.name}: ${file.size ? "größer als 25 MB" : "Datei ist leer"}`);
        continue;
      }
      const id = crypto.randomUUID();
      const path = docPath(userId, id);
      try {
        const up = await supabase.storage
          .from(DOC_BUCKET)
          .upload(path, file, { contentType: file.type || "application/octet-stream" });
        if (up.error) throw up.error;
        const { error } = await supabase.from("documents").insert({
          id,
          user_id: userId,
          name: (file.name.replace(/\.[^.]+$/, "").trim() || "Dokument").slice(0, 200),
          kategorie: active ?? "Sonstiges",
          datei: file.name || "Dokument",
          mime: file.type || null,
          bytes: file.size,
          alt,
        });
        if (error) {
          // keine verwaiste Datei zurücklassen
          await supabase.storage.from(DOC_BUCKET).remove([path]);
          throw error;
        }
        lastId = id;
      } catch (e) {
        failed.push(`${file.name}: ${(e as { message?: string } | null)?.message || "Hochladen fehlgeschlagen"}`);
      }
    }
    setProgress(null);
    setErrors(failed);
    if (files.length === 1 && lastId) {
      // Direkt benennen und einsortieren lassen
      setQuery("");
      setEditId(lastId);
    }
    router.refresh();
  }

  async function save(e: FormEvent<HTMLFormElement>, d: Doc) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    const name = String(form.get("name") ?? "").trim();
    if (!name) return setErrors(["Bitte einen Namen eintragen."]);
    setBusy(true);
    const { error } = await createClient()
      .from("documents")
      .update({ name, kategorie: String(form.get("kategorie")) })
      .eq("id", d.id);
    setBusy(false);
    if (error) return setErrors(["Speichern hat nicht geklappt: " + error.message]);
    setErrors([]);
    setEditId(null);
    router.refresh();
  }

  async function move(d: Doc) {
    setBusy(true);
    const { error } = await createClient().from("documents").update({ alt: !d.alt }).eq("id", d.id);
    setBusy(false);
    if (error) return setErrors(["Verschieben hat nicht geklappt: " + error.message]);
    setErrors([]);
    setEditId(null);
    router.refresh();
  }

  async function remove(d: Doc) {
    if (!confirm(`„${d.name}“ endgültig löschen? Das lässt sich nicht rückgängig machen.`)) return;
    setBusy(true);
    const supabase = createClient();
    // Erst die Datei: Scheitert das, bleibt der Eintrag sichtbar und löschbar
    const file = await supabase.storage.from(DOC_BUCKET).remove([docPath(userId, d.id)]);
    const error = file.error ?? (await supabase.from("documents").delete().eq("id", d.id)).error;
    setBusy(false);
    if (error) return setErrors(["Löschen hat nicht geklappt: " + error.message]);
    setErrors([]);
    setEditId(null);
    router.refresh();
  }

  return (
    <div className="pb-10 pt-2">
      <div className="mb-3 flex items-center justify-between gap-3">
        <h1 className="text-2xl font-extrabold uppercase leading-tight tracking-tight">Meine Dokumente</h1>
        <button
          type="button"
          disabled={!!progress}
          onClick={() => fileRef.current?.click()}
          className="shrink-0 rounded-xl bg-[var(--copper)] px-4 py-2.5 text-sm font-bold text-[#1A1209] disabled:opacity-60"
        >
          {progress ?? "+ Hochladen"}
        </button>
        <input
          ref={fileRef}
          type="file"
          multiple
          aria-label="Dokumente auswählen"
          className="hidden"
          onChange={(e) => {
            const files = [...(e.target.files ?? [])];
            e.target.value = "";
            if (files.length) upload(files);
          }}
        />
      </div>

      {errors.length > 0 && (
        <ul role="alert" className="mb-3 text-[13px] text-[#E0603A]">
          {errors.map((e) => (
            <li key={e}>{e}</li>
          ))}
        </ul>
      )}

      {docs.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-[var(--hairline)] p-5 text-center">
          <div className="mb-1 text-base font-bold">Noch keine Dokumente</div>
          <p className="text-[13px] text-[var(--text-faint)]">
            Lade Verträge, Ausweise oder Zeugnisse als PDF, Foto oder andere Datei hoch, je bis 25 MB. In der App siehst nur
            du sie.
          </p>
        </div>
      ) : (
        <>
          <div
            role="group"
            aria-label="Ablage"
            className="mb-3 flex gap-1 rounded-xl border border-[var(--hairline)] bg-[var(--surface)] p-1"
          >
            {[false, true].map((a) => (
              <button
                key={String(a)}
                type="button"
                aria-pressed={alt === a}
                onClick={() => openTab(a)}
                className={`flex-1 rounded-lg py-2 text-[13px] font-semibold ${
                  alt === a ? "bg-[var(--surface-raised)] text-[var(--text)]" : "text-[var(--text-faint)]"
                }`}
              >
                {a ? "Alt" : "Aktuell"} ({docs.filter((d) => d.alt === a).length})
              </button>
            ))}
          </div>
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Dokument suchen …"
            aria-label="Dokumente durchsuchen"
            className={`${field} bg-[var(--surface)]`}
          />
          <div className="-mx-4 my-3 flex gap-1.5 overflow-x-auto px-4" role="group" aria-label="Kategorie">
            {[null, ...used].map((k) => (
              <button
                key={k ?? "alle"}
                type="button"
                aria-pressed={active === k}
                onClick={() => setFilter(k)}
                className={`shrink-0 rounded-full border px-3 py-1.5 text-[12.5px] font-semibold ${
                  active === k
                    ? "border-[var(--copper)] bg-[rgba(217,123,63,0.12)] text-[var(--copper)]"
                    : "border-[var(--hairline)] text-[var(--text-dim)]"
                }`}
              >
                {k ?? "Alle"}
              </button>
            ))}
          </div>

          {shown.length === 0 && (
            <p className="py-6 text-center text-[13px] text-[var(--text-faint)]">
              {q ? "Nichts gefunden." : alt ? "Hier liegen Dokumente, die nicht mehr gelten." : "Keine aktuellen Dokumente."}
            </p>
          )}
          {elsewhere > 0 && (
            <button
              type="button"
              onClick={() => openTab(!alt)}
              className="mb-3 w-full text-center text-[13px] font-semibold text-[var(--copper)]"
            >
              {elsewhere} Treffer unter „{alt ? "Aktuell" : "Alt"}“ anzeigen
            </button>
          )}
          <ul className="space-y-2">
            {shown.map((d) => (
              <li key={d.id} className="rounded-2xl border border-[var(--hairline)] bg-[var(--surface)]">
                <div className="flex items-center">
                  <a
                    href={`/documents/file/${d.id}`}
                    target="_blank"
                    rel="noopener"
                    className="flex min-w-0 flex-1 items-center gap-3 p-3"
                  >
                    <span className="text-2xl leading-none">{icon(d)}</span>
                    <span className="min-w-0">
                      <span className="block truncate text-[15px] font-bold leading-tight">{d.name}</span>
                      <span className="block truncate text-[12px] text-[var(--text-faint)]">
                        {d.kategorie} · {dateFmt.format(new Date(d.created_at))} · {size(d.bytes)}
                      </span>
                    </span>
                  </a>
                  <button
                    type="button"
                    aria-label={`${d.name} bearbeiten`}
                    aria-expanded={editId === d.id}
                    onClick={() => setEditId(editId === d.id ? null : d.id)}
                    className="h-12 w-12 shrink-0 text-lg text-[var(--text-faint)]"
                  >
                    ⋯
                  </button>
                </div>
                {editId === d.id && (
                  <form onSubmit={(e) => save(e, d)} className="space-y-2 border-t border-[var(--hairline)] p-3">
                    <input name="name" defaultValue={d.name} maxLength={200} required aria-label="Name" className={field} />
                    <select name="kategorie" defaultValue={d.kategorie} aria-label="Kategorie" className={field}>
                      {DOC_KATEGORIEN.map((k) => (
                        <option key={k}>{k}</option>
                      ))}
                    </select>
                    <div className="flex flex-wrap items-center gap-2 pt-1">
                      <button
                        disabled={busy}
                        className="rounded-lg bg-[var(--copper)] px-4 py-2 text-[12.5px] font-bold text-[#1A1209] disabled:opacity-60"
                      >
                        Speichern
                      </button>
                      <button type="button" disabled={busy} onClick={() => move(d)} className={`${ghost} disabled:opacity-60`}>
                        {d.alt ? "Wieder aktuell" : "Zu „Alt“"}
                      </button>
                      <a href={`/documents/file/${d.id}?download=1`} className={ghost}>
                        Herunterladen
                      </a>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => remove(d)}
                        className="ml-auto px-2 py-2 text-[12.5px] font-semibold text-[#E0603A] disabled:opacity-60"
                      >
                        Löschen
                      </button>
                    </div>
                  </form>
                )}
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  );
}
