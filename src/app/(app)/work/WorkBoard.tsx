"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import {
  WORK_BUCKET,
  buildIndex,
  excerpt,
  isWorkContent,
  search,
  workContentPath,
  type WorkBlock,
  type WorkChapter,
  type WorkContent,
} from "@/lib/work/content";
import { saveBookmarkNote, setBookmark } from "./actions";

export type Bookmark = { blockId: string; titel: string; ort: string | null; notiz: string | null };

const CACHE = "fitai-work-v1";
const cacheKey = (version: string) => `/__fitai-work-content?v=${encodeURIComponent(version)}`;

/** Lädt den Inhalt einmal und hält ihn im Browser-Cache, bis eine neue Version hochgeladen wird. */
async function loadContent(source: { url: string; version: string }): Promise<WorkContent> {
  const key = cacheKey(source.version);
  let cache: Cache | null = null;
  try {
    cache = await caches.open(CACHE);
    const hit = await cache.match(key);
    if (hit) return (await hit.json()) as WorkContent;
  } catch {
    cache = null; // kein Cache (z. B. privates Fenster) → einfach laden
  }
  const res = await fetch(source.url);
  if (!res.ok) throw new Error(`Inhalt konnte nicht geladen werden (${res.status}).`);
  const text = await res.text();
  if (cache) {
    try {
      for (const old of await cache.keys()) await cache.delete(old);
      await cache.put(key, new Response(text, { headers: { "Content-Type": "application/json" } }));
    } catch {
      // Cache voll oder nicht erlaubt — nicht schlimm
    }
  }
  return JSON.parse(text) as WorkContent;
}

function findChapter(content: WorkContent | null, chapterId: string | null) {
  if (!content || !chapterId) return null;
  for (const area of content.bereiche) {
    const k = area.kapitel.find((c) => c.id === chapterId);
    if (k) return { area, chapter: k };
  }
  return null;
}

export default function WorkBoard({
  userId,
  source,
  bookmarks: initialBookmarks,
  setupMissing,
}: {
  userId: string;
  source: { url: string; version: string } | null;
  bookmarks: Bookmark[];
  setupMissing: boolean;
}) {
  const router = useRouter();
  const params = useSearchParams();
  const q = params.get("q") ?? "";
  const chapterId = params.get("k");
  const focusId = params.get("b");
  const showMarks = params.get("m") === "1";

  const [content, setContent] = useState<WorkContent | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [query, setQuery] = useState(q);
  // Zurück/Vor ändert ?q= — dann das Eingabefeld nachziehen (statt die alte Suche erneut zu pushen)
  const [prevQ, setPrevQ] = useState(q);
  if (q !== prevQ) {
    setPrevQ(q);
    setQuery(q);
  }
  const [marks, setMarks] = useState<Map<string, Bookmark>>(() => new Map(initialBookmarks.map((b) => [b.blockId, b])));
  const [toast, setToast] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(null), msg.length > 50 ? 4500 : 2200);
  }, []);

  useEffect(() => {
    if (!source) return;
    let cancelled = false;
    loadContent(source)
      .then((c) => {
        if (cancelled) return;
        if (isWorkContent(c)) setContent(c);
        else setLoadError("Die gespeicherte Datei ist kein Berufshelfer-Inhalt.");
      })
      .catch((e: unknown) => {
        if (!cancelled) setLoadError(e instanceof Error ? e.message : "Laden fehlgeschlagen.");
      });
    return () => {
      cancelled = true;
    };
  }, [source]);

  const index = useMemo(() => (content ? buildIndex(content) : []), [content]);
  const byBlock = useMemo(() => new Map(index.map((e) => [e.block.id, e])), [index]);
  const chapter = useMemo(() => findChapter(content, chapterId), [content, chapterId]);
  const results = useMemo(() => (q && !chapterId ? search(index, q) : []), [index, q, chapterId]);

  // URL als Zustand: Zurück-Taste funktioniert, ohne die Seite neu zu laden
  const go = useCallback((next: Record<string, string | null>, replace = false) => {
    const p = new URLSearchParams();
    for (const [k, v] of Object.entries(next)) if (v) p.set(k, v);
    const url = p.size ? `/work?${p}` : "/work";
    if (replace) window.history.replaceState(null, "", url);
    else window.history.pushState(null, "", url);
  }, []);

  // Eingabe → Suche (ersetzt den Verlaufseintrag statt bei jedem Buchstaben einen neuen anzulegen)
  useEffect(() => {
    if (query === q) return;
    const t = setTimeout(() => go({ q: query.trim() || null }, !!q), 160);
    return () => clearTimeout(t);
  }, [query, q, go]);

  async function upload(file: File) {
    setUploading(true);
    try {
      const text = await file.text();
      let parsed: unknown;
      try {
        parsed = JSON.parse(text);
      } catch {
        throw new Error("Die Datei ist kein JSON. Nimm die Berufshelfer.json, die der Generator neben die HTML-Datei legt.");
      }
      if (!isWorkContent(parsed)) throw new Error("Das ist keine Berufshelfer.json.");
      const supabase = createClient();
      const { error } = await supabase.storage
        .from(WORK_BUCKET)
        .upload(workContentPath(userId), new Blob([text], { type: "application/json" }), {
          upsert: true,
          contentType: "application/json",
        });
      if (error) throw new Error("Hochladen fehlgeschlagen: " + error.message);
      showToast(`Inhalt aktualisiert (Stand ${parsed.stand})`);
      router.refresh();
    } catch (e) {
      showToast(e instanceof Error ? e.message : "Hochladen fehlgeschlagen.");
    } finally {
      setUploading(false);
    }
  }

  async function toggleMark(block: WorkBlock, ort: string) {
    const marked = !marks.has(block.id);
    const next = new Map(marks);
    if (marked) next.set(block.id, { blockId: block.id, titel: block.titel, ort, notiz: null });
    else next.delete(block.id);
    setMarks(next);
    const result = await setBookmark(block.id, marked, { titel: block.titel || ort, ort });
    if ("error" in result) {
      setMarks(marks);
      showToast(result.error);
    } else showToast(marked ? "Auf der Merkliste" : "Von der Merkliste genommen");
  }

  async function saveNote(block: WorkBlock, ort: string, notiz: string) {
    const prev = marks.get(block.id);
    if ((prev?.notiz ?? "") === notiz.trim()) return;
    const result = await saveBookmarkNote(block.id, notiz, { titel: block.titel || ort, ort });
    if ("error" in result) {
      showToast(result.error);
      return;
    }
    setMarks(new Map(marks).set(block.id, { blockId: block.id, titel: block.titel, ort, notiz: notiz.trim() || null }));
    showToast("Notiz gespeichert");
  }

  const uploadInput = (
    <input
      ref={fileRef}
      type="file"
      accept=".json,application/json"
      className="hidden"
      onChange={(e) => {
        const f = e.target.files?.[0];
        e.target.value = "";
        if (f) upload(f);
      }}
    />
  );

  // ---------- Leer / Einrichtung ----------
  if (setupMissing) {
    return (
      <div className="pt-2">
        <h1 className="text-3xl font-extrabold uppercase tracking-tight">Berufshelfer</h1>
        <div className="mt-4 rounded-2xl border border-[var(--copper-dim)] bg-[rgba(217,123,63,0.08)] p-4 text-[13px] text-[var(--text-dim)]">
          <b className="text-[var(--text)]">Datenbank noch nicht eingerichtet.</b> Führe einmal die Migration{" "}
          <code className="font-mono">supabase/migrations/0012_finance_work.sql</code> im Supabase SQL Editor aus und lade
          die Seite neu.
        </div>
      </div>
    );
  }
  if (!source) {
    return (
      <div className="pt-2">
        <h1 className="text-3xl font-extrabold uppercase tracking-tight">Berufshelfer</h1>
        <div className="mt-4 rounded-2xl border border-dashed border-[var(--hairline)] p-5 text-center">
          <div className="mb-1 text-base font-bold">Noch kein Inhalt hinterlegt</div>
          <p className="mb-4 text-[13px] text-[var(--text-faint)]">
            Der Berufshelfer-Inhalt kommt aus deiner Lern-App und liegt nur in deinem Konto, nicht öffentlich. Lade die{" "}
            <b>Berufshelfer.json</b> hoch, die der Generator neben die HTML-Datei schreibt.
          </p>
          <button
            onClick={() => fileRef.current?.click()}
            disabled={uploading}
            className="rounded-xl bg-[var(--copper)] px-5 py-2.5 text-sm font-bold text-[#1A1209] disabled:opacity-60"
          >
            {uploading ? "Lade hoch…" : "Berufshelfer.json hochladen"}
          </button>
          {uploadInput}
        </div>
        {toast && <Toast text={toast} />}
      </div>
    );
  }

  return (
    <div className="pb-16">
      <div className="sticky top-0 z-20 -mx-4 bg-[var(--bg)] px-4 pb-2 pt-2">
        <div className="mb-2 flex items-center justify-between gap-2">
          <button onClick={() => go({})} className="text-left">
            <h1 className="text-2xl font-extrabold uppercase leading-none tracking-tight">Berufshelfer</h1>
          </button>
          <button
            onClick={() => go({ m: "1" }, false)}
            aria-pressed={showMarks}
            className={`rounded-full border px-3 py-1.5 text-[12px] font-semibold ${
              showMarks
                ? "border-[var(--copper)] bg-[rgba(217,123,63,0.12)] text-[var(--copper)]"
                : "border-[var(--hairline)] text-[var(--text-dim)]"
            }`}
          >
            ★ Merkliste {marks.size > 0 && marks.size}
          </button>
        </div>
        <div className="relative">
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Nachschlagen: Kaution, § 558, Rückstellung, 274 …"
            aria-label="Berufshelfer durchsuchen"
            className="w-full rounded-xl border border-[var(--hairline)] bg-[var(--surface)] p-3 pr-9 text-[15px] outline-none focus:border-[var(--copper)]"
          />
          {query && (
            <button
              onClick={() => {
                setQuery("");
                go({}, true);
              }}
              aria-label="Suche leeren"
              className="absolute right-2 top-1/2 -translate-y-1/2 px-1.5 text-[var(--text-faint)]"
            >
              ✕
            </button>
          )}
        </div>
      </div>

      {loadError && <p className="mt-3 text-[13px] text-[#E0603A]">{loadError}</p>}
      {!content && !loadError && <p className="py-10 text-center font-mono text-[12px] text-[var(--text-faint)]">Lade Inhalt…</p>}

      {content && chapter && (
        <ChapterView
          areaTitle={chapter.area.titel}
          chapter={chapter.chapter}
          focusId={focusId}
          highlight={q}
          marks={marks}
          onBack={() => window.history.back()}
          onToggle={(b) => toggleMark(b, `${chapter.area.titel} › ${chapter.chapter.titel}`)}
          onNote={(b, n) => saveNote(b, `${chapter.area.titel} › ${chapter.chapter.titel}`, n)}
        />
      )}

      {content && !chapter && q && (
        <div className="mt-2">
          <p className="mb-2 text-[12.5px] text-[var(--text-faint)]">
            {results.length
              ? `${results.length} Treffer${results.length > 60 ? ", die ersten 60" : ""}`
              : `Nichts gefunden für „${q}“. Versuch ein kürzeres Wort.`}
          </p>
          <ul className="space-y-1.5">
            {results.slice(0, 60).map((e) => {
              const ex = excerpt(e.text, q);
              return (
                <li key={e.block.id}>
                  <button
                    onClick={() => go({ q, k: e.chapter.id, b: e.block.id })}
                    className="block w-full rounded-xl border border-[var(--hairline)] bg-[var(--surface)] px-3 py-2.5 text-left"
                  >
                    <span className="block truncate font-mono text-[10px] uppercase tracking-[0.06em] text-[var(--copper)]">{e.ort}</span>
                    <span className="block text-sm font-bold">
                      {marks.has(e.block.id) && "★ "}
                      {e.block.titel || "Abschnitt"}
                    </span>
                    <span className="line-clamp-2 text-[12.5px] text-[var(--text-dim)]">
                      {ex.before}
                      {ex.match && <mark className="rounded bg-[rgba(217,123,63,0.35)] px-0.5 text-inherit">{ex.match}</mark>}
                      {ex.after}
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        </div>
      )}

      {content && !chapter && !q && showMarks && (
        <div className="mt-2 space-y-1.5">
          {marks.size === 0 ? (
            <p className="rounded-2xl border border-dashed border-[var(--hairline)] p-5 text-center text-[13px] text-[var(--text-faint)]">
              Noch nichts gemerkt. Tipp in einem Abschnitt auf ☆, dann landet er hier — mit eigener Notiz, wenn du willst.
            </p>
          ) : (
            [...marks.values()].map((m) => {
              const e = byBlock.get(m.blockId);
              return (
                <div key={m.blockId} className="rounded-xl border border-[var(--hairline)] bg-[var(--surface)] px-3 py-2.5">
                  <button
                    disabled={!e}
                    onClick={() => e && go({ k: e.chapter.id, b: e.block.id })}
                    className="block w-full text-left disabled:opacity-50"
                  >
                    <span className="block truncate font-mono text-[10px] uppercase tracking-[0.06em] text-[var(--copper)]">
                      {e?.ort ?? m.ort ?? ""}
                    </span>
                    <span className="block text-sm font-bold">★ {e?.block.titel || m.titel}</span>
                    {m.notiz && <span className="mt-0.5 block whitespace-pre-line text-[12.5px] text-[var(--text-dim)]">📝 {m.notiz}</span>}
                  </button>
                  {!e && (
                    <p className="mt-1 text-[11.5px] text-[var(--text-faint)]">
                      Diesen Abschnitt gibt es im aktuellen Inhalt nicht mehr.{" "}
                      <button
                        onClick={async () => {
                          const r = await setBookmark(m.blockId, false, { titel: m.titel, ort: m.ort ?? "" });
                          if ("ok" in r) {
                            const next = new Map(marks);
                            next.delete(m.blockId);
                            setMarks(next);
                          }
                        }}
                        className="underline"
                      >
                        Entfernen
                      </button>
                    </p>
                  )}
                </div>
              );
            })
          )}
        </div>
      )}

      {content && !chapter && !q && !showMarks && (
        <div className="mt-2 space-y-2">
          {content.bereiche.map((area) => (
            <details key={area.id} className="group rounded-2xl border border-[var(--hairline)] bg-[var(--surface)]">
              <summary className="flex cursor-pointer list-none items-center gap-3 px-3.5 py-3">
                <span className="min-w-0 flex-1">
                  <span className="block text-[15px] font-bold">{area.titel}</span>
                  <span className="line-clamp-1 text-[12px] text-[var(--text-faint)]">{area.kurz}</span>
                </span>
                <span className="shrink-0 font-mono text-[10.5px] text-[var(--text-faint)]">{area.kapitel.length}</span>
                <span className="shrink-0 text-[var(--text-faint)] transition-transform group-open:rotate-90">›</span>
              </summary>
              <ul className="border-t border-[var(--hairline)] px-1.5 py-1.5">
                {area.kapitel.map((k) => (
                  <li key={k.id}>
                    <button
                      onClick={() => go({ k: k.id })}
                      className="flex w-full items-center justify-between gap-2 rounded-lg px-2 py-2 text-left text-[13.5px] hover:bg-[var(--surface-raised)]"
                    >
                      <span>{k.titel}</span>
                      <span className="shrink-0 font-mono text-[10px] text-[var(--text-faint)]">{k.bloecke.length}</span>
                    </button>
                  </li>
                ))}
              </ul>
            </details>
          ))}
          <p className="px-1 pt-2 text-[11.5px] text-[var(--text-faint)]">
            Stand der Inhalte: {content.stand}. Rechtsstand prüfen, bevor du dich im Job darauf berufst, vor allem bei
            Mietrecht, GEG und Steuern.{" "}
            <button onClick={() => fileRef.current?.click()} disabled={uploading} className="underline">
              {uploading ? "Lade hoch…" : "Neuen Inhalt hochladen"}
            </button>
          </p>
          {uploadInput}
        </div>
      )}

      {toast && <Toast text={toast} />}
    </div>
  );
}

function Toast({ text }: { text: string }) {
  return (
    <div
      role="status"
      className="fixed bottom-6 left-1/2 z-[60] max-w-[90vw] -translate-x-1/2 rounded-full border border-[var(--hairline)] bg-[var(--surface-raised)] px-4 py-2.5 text-center text-[12.5px]"
    >
      {text}
    </div>
  );
}

function ChapterView({
  areaTitle,
  chapter,
  focusId,
  highlight,
  marks,
  onBack,
  onToggle,
  onNote,
}: {
  areaTitle: string;
  chapter: WorkChapter;
  focusId: string | null;
  highlight: string;
  marks: Map<string, Bookmark>;
  onBack: () => void;
  onToggle: (b: WorkBlock) => void;
  onNote: (b: WorkBlock, notiz: string) => void;
}) {
  const rootRef = useRef<HTMLDivElement>(null);

  // Zum Treffer springen und das Suchwort markieren
  useEffect(() => {
    const root = rootRef.current;
    if (!root) return;
    if (!focusId) {
      window.scrollTo({ top: 0 });
      return;
    }
    const el = root.querySelector<HTMLElement>(`[data-block="${CSS.escape(focusId)}"]`);
    if (!el) return;
    el.querySelectorAll("details").forEach((d) => (d.open = true));
    el.scrollIntoView({ block: "start" });
    el.classList.remove("bh-flash");
    void el.offsetWidth;
    el.classList.add("bh-flash");
    const word = highlight.trim().split(/\s+/)[0]?.toLowerCase();
    if (!word || word.length < 2) return;
    const body = el.querySelector(".bh-body");
    if (!body) return;
    const walker = document.createTreeWalker(body, NodeFilter.SHOW_TEXT);
    const nodes: Text[] = [];
    for (let n = walker.nextNode(); n; n = walker.nextNode()) {
      if ((n as Text).data.toLowerCase().includes(word)) nodes.push(n as Text);
    }
    for (const t of nodes.slice(0, 30)) {
      const i = t.data.toLowerCase().indexOf(word);
      const hit = t.splitText(i);
      hit.splitText(word.length);
      const mark = document.createElement("mark");
      mark.className = "bh-mark";
      mark.textContent = hit.data;
      hit.replaceWith(mark);
    }
  }, [focusId, highlight, chapter.id]);

  return (
    <div ref={rootRef} className="mt-1">
      <button onClick={onBack} className="mb-2 font-mono text-[11px] text-[var(--text-faint)] underline">
        ← zurück
      </button>
      <div className="font-mono text-[10.5px] uppercase tracking-[0.1em] text-[var(--copper)]">{areaTitle}</div>
      <h2 className="text-[22px] font-extrabold leading-tight tracking-tight">{chapter.titel}</h2>
      {chapter.unter && (
        <p className="mt-1 text-[13px] text-[var(--text-dim)]" dangerouslySetInnerHTML={{ __html: chapter.unter }} />
      )}
      <div className="bh mt-3 space-y-2.5">
        {chapter.bloecke.map((b) => (
          <BlockCard
            // Neu aufbauen, wenn ein anderer Treffer markiert werden soll
            key={b.id + (b.id === focusId ? `:${highlight}` : "")}
            block={b}
            mark={marks.get(b.id)}
            onToggle={() => onToggle(b)}
            onNote={(n) => onNote(b, n)}
          />
        ))}
      </div>
    </div>
  );
}

function BlockCard({
  block,
  mark,
  onToggle,
  onNote,
}: {
  block: WorkBlock;
  mark: Bookmark | undefined;
  onToggle: () => void;
  onNote: (notiz: string) => void;
}) {
  const [note, setNote] = useState(mark?.notiz ?? "");
  const [editing, setEditing] = useState(false);

  if (block.art === "anm") {
    return <div data-block={block.id} className="bh-anm bh-body" dangerouslySetInnerHTML={{ __html: block.html }} />;
  }
  return (
    <section data-block={block.id} className={`bh-card bh-${block.art}`}>
      <div className="mb-1.5 flex items-start gap-2">
        <h3 className="min-w-0 flex-1 text-[15px] font-bold leading-snug" dangerouslySetInnerHTML={{ __html: block.titelHtml }} />
        <button
          onClick={onToggle}
          aria-pressed={!!mark}
          aria-label={mark ? "Von der Merkliste nehmen" : "Auf die Merkliste"}
          className={`-mr-1 -mt-0.5 shrink-0 px-1 text-lg leading-none ${mark ? "text-[var(--copper)]" : "text-[var(--text-faint)]"}`}
        >
          {mark ? "★" : "☆"}
        </button>
      </div>
      <div className="bh-body" dangerouslySetInnerHTML={{ __html: block.html }} />
      {mark &&
        (editing || mark.notiz ? (
          <textarea
            value={note}
            autoFocus={editing}
            onChange={(e) => setNote(e.target.value)}
            onBlur={() => {
              setEditing(false);
              onNote(note);
            }}
            placeholder="Eigene Notiz (z. B. wie ihr das im Betrieb handhabt)"
            className="mt-2 min-h-[64px] w-full resize-y rounded-lg border border-[var(--hairline)] bg-[var(--surface-raised)] p-2 text-[13px] outline-none focus:border-[var(--copper)]"
          />
        ) : (
          <button onClick={() => setEditing(true)} className="mt-2 text-[12px] font-semibold text-[var(--copper)]">
            + Notiz
          </button>
        ))}
    </section>
  );
}
