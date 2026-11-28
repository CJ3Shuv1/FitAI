"use client";

import { useEffect, useState } from "react";
import {
  KAT_AUSGABE,
  KAT_EINNAHME,
  KAT_SCHULD,
  KAT_VERMOEGEN,
  RHYTHMUS,
  zahl,
  type Posten,
  type Rhythmus,
  type Wiederkehrend,
} from "@/lib/finance/calc";
import { deleteFinanceRow, savePosten, saveWiederkehrend } from "./actions";

export type FormTarget =
  | { kind: "wiederkehrend"; row?: Wiederkehrend; richtung: "einnahme" | "ausgabe" }
  | { kind: "posten"; row?: Posten; art: "vermoegen" | "schuld"; kredit?: boolean };

const fieldClass =
  "w-full rounded-lg border border-[var(--hairline)] bg-[var(--surface)] p-2.5 text-sm outline-none focus:border-[var(--copper)]";
const labelClass = "mb-1 block font-mono text-[10px] uppercase tracking-[0.1em] text-[var(--text-faint)]";
const deZahl = (n: number | null | undefined) => (n === null || n === undefined ? "" : String(n).replace(".", ","));

function Field({
  label,
  hint,
  children,
  wide,
}: {
  label: string;
  hint?: string;
  children: React.ReactNode;
  wide?: boolean;
}) {
  return (
    <label className={wide ? "col-span-2 block" : "block"}>
      <span className={labelClass}>{label}</span>
      {children}
      {hint && <span className="mt-0.5 block text-[11px] text-[var(--text-faint)]">{hint}</span>}
    </label>
  );
}

export default function FinanceForm({
  target,
  onClose,
  onSaved,
  showToast,
}: {
  target: FormTarget;
  onClose: () => void;
  onSaved: () => void;
  showToast: (msg: string) => void;
}) {
  const w = target.kind === "wiederkehrend" ? target.row : undefined;
  const p = target.kind === "posten" ? target.row : undefined;

  const [richtung, setRichtung] = useState(target.kind === "wiederkehrend" ? (w?.richtung ?? target.richtung) : "ausgabe");
  const [art, setArt] = useState(target.kind === "posten" ? (p?.art ?? target.art) : "vermoegen");
  const [name, setName] = useState(w?.name ?? p?.name ?? "");
  const [betrag, setBetrag] = useState(deZahl(w?.betrag ?? p?.betrag));
  const [kategorie, setKategorie] = useState(w?.kategorie ?? p?.kategorie ?? (target.kind === "posten" && target.kredit ? "Kredit" : ""));
  const [rhythmus, setRhythmus] = useState<Rhythmus>(w?.rhythmus ?? "monatlich");
  const [stichtag, setStichtag] = useState(w?.stichtag ? String(w.stichtag) : "");
  const [start, setStart] = useState(w?.start ?? "");
  const [ende, setEnde] = useState(w?.ende ?? "");
  const [aktiv, setAktiv] = useState(w?.aktiv ?? true);
  const [zins, setZins] = useState(deZahl(p?.zins));
  const [rate, setRate] = useState(deZahl(p?.rate));
  const [notiz, setNotiz] = useState(p?.notiz ?? "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [onClose]);

  const editing = !!(w ?? p);
  const schuld = target.kind === "posten" && art === "schuld";
  const title =
    target.kind === "wiederkehrend"
      ? editing
        ? "Bearbeiten"
        : richtung === "einnahme"
          ? "Neue Einnahme"
          : "Neue Fixkosten"
      : editing
        ? "Bearbeiten"
        : target.kredit
          ? "Neuer Kredit"
          : schuld
            ? "Neue Schuld"
            : "Neues Vermögen";
  const kategorien =
    target.kind === "wiederkehrend"
      ? richtung === "einnahme"
        ? KAT_EINNAHME
        : KAT_AUSGABE
      : schuld
        ? KAT_SCHULD
        : KAT_VERMOEGEN;

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    const b = zahl(betrag);
    if (!Number.isFinite(b) || b < 0) {
      setError("Gib den Betrag als positive Zahl ein, zum Beispiel 49,99.");
      return;
    }
    setBusy(true);
    const result =
      target.kind === "wiederkehrend"
        ? await saveWiederkehrend({
            id: w?.id,
            richtung,
            name,
            kategorie: kategorie || null,
            betrag: b,
            rhythmus,
            stichtag: stichtag ? parseInt(stichtag, 10) : null,
            start: start || null,
            ende: ende || null,
            aktiv,
          })
        : await savePosten({
            id: p?.id,
            art,
            name,
            kategorie: kategorie || null,
            betrag: b,
            zins: schuld && zins.trim() ? zahl(zins) : null,
            rate: schuld && rate.trim() ? zahl(rate) : null,
            notiz: notiz || null,
          });
    setBusy(false);
    if ("error" in result) {
      setError(result.error);
      return;
    }
    showToast("Gespeichert");
    onSaved();
  }

  async function remove() {
    const id = w?.id ?? p?.id;
    if (!id) return;
    setBusy(true);
    const result = await deleteFinanceRow(target.kind === "wiederkehrend" ? "fin_wiederkehrend" : "fin_posten", id);
    setBusy(false);
    if ("error" in result) {
      setError(result.error);
      return;
    }
    showToast("Gelöscht");
    onSaved();
  }

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/70" onClick={onClose}>
      <form
        role="dialog"
        aria-modal="true"
        aria-label={title}
        onSubmit={submit}
        onClick={(e) => e.stopPropagation()}
        className="max-h-[90dvh] w-full max-w-[560px] overflow-y-auto rounded-t-[22px] border border-b-0 border-[var(--hairline)] bg-[var(--bg)] p-4 pb-8"
      >
        <div className="mx-auto mb-3 h-1 w-10 rounded bg-[var(--hairline)]" />
        <div className="mb-3 flex items-center justify-between">
          <h2 className="text-[20px] font-extrabold tracking-tight">{title}</h2>
          <button type="button" onClick={onClose} aria-label="Schließen" className="h-9 w-9 rounded-lg text-lg text-[var(--text-faint)]">
            ✕
          </button>
        </div>

        <div className="grid grid-cols-2 gap-2.5">
          {target.kind === "wiederkehrend" ? (
            <Field label="Art">
              <select value={richtung} onChange={(e) => setRichtung(e.target.value as "einnahme" | "ausgabe")} className={fieldClass}>
                <option value="ausgabe">Ausgabe</option>
                <option value="einnahme">Einnahme</option>
              </select>
            </Field>
          ) : (
            <Field label="Art">
              <select value={art} onChange={(e) => setArt(e.target.value as "vermoegen" | "schuld")} className={fieldClass}>
                <option value="vermoegen">Vermögen</option>
                <option value="schuld">Schuld</option>
              </select>
            </Field>
          )}
          <Field label={schuld ? "Restschuld in €" : target.kind === "posten" ? "Aktueller Wert in €" : "Betrag in €"}>
            <input
              required
              inputMode="decimal"
              value={betrag}
              onChange={(e) => setBetrag(e.target.value)}
              placeholder="0,00"
              className={fieldClass}
            />
          </Field>
          <Field label="Bezeichnung" wide>
            <input
              required
              autoFocus={!editing}
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder={
                target.kind === "wiederkehrend"
                  ? richtung === "einnahme"
                    ? "Gehalt"
                    : "Miete, Handyvertrag, Netflix …"
                  : schuld
                    ? "Autokredit, Dispo …"
                    : "Girokonto, Tagesgeld, Depot …"
              }
              className={fieldClass}
            />
          </Field>
          <Field label="Kategorie" wide>
            <input list="fin-kategorien" value={kategorie} onChange={(e) => setKategorie(e.target.value)} placeholder={kategorien[0]} className={fieldClass} />
            <datalist id="fin-kategorien">
              {kategorien.map((k) => (
                <option key={k} value={k} />
              ))}
            </datalist>
          </Field>

          {target.kind === "wiederkehrend" && (
            <>
              <Field label="Wie oft">
                <select value={rhythmus} onChange={(e) => setRhythmus(e.target.value as Rhythmus)} className={fieldClass}>
                  {Object.entries(RHYTHMUS).map(([k, v]) => (
                    <option key={k} value={k}>
                      {v.label}
                    </option>
                  ))}
                </select>
              </Field>
              <Field label="Tag im Monat" hint="für „die nächsten 31 Tage“">
                <input type="number" inputMode="numeric" min={1} max={31} value={stichtag} onChange={(e) => setStichtag(e.target.value)} placeholder="1–31" className={fieldClass} />
              </Field>
              <Field label="Erste Fälligkeit" hint="wichtig bei vierteljährlich / jährlich">
                <input type="date" value={start} onChange={(e) => setStart(e.target.value)} className={fieldClass} />
              </Field>
              <Field label="Läuft bis" hint="optional">
                <input type="date" value={ende} min={start || undefined} onChange={(e) => setEnde(e.target.value)} className={fieldClass} />
              </Field>
              {editing && (
                <label className="col-span-2 flex items-center gap-2 text-sm text-[var(--text-dim)]">
                  <input type="checkbox" checked={aktiv} onChange={(e) => setAktiv(e.target.checked)} className="h-4 w-4 accent-[var(--copper)]" />
                  Aktiv (zählt in den Monatszahlen)
                </label>
              )}
            </>
          )}

          {schuld && (
            <>
              <Field label="Sollzins % p. a." hint="nur bei Krediten">
                <input inputMode="decimal" value={zins} onChange={(e) => setZins(e.target.value)} placeholder="z. B. 5,9" className={fieldClass} />
              </Field>
              <Field label="Rate im Monat in €" hint="zählt automatisch zu den Ausgaben">
                <input inputMode="decimal" value={rate} onChange={(e) => setRate(e.target.value)} placeholder="0,00" className={fieldClass} />
              </Field>
            </>
          )}
          {target.kind === "posten" && (
            <Field label="Notiz" wide>
              <input value={notiz} onChange={(e) => setNotiz(e.target.value)} placeholder="optional" className={fieldClass} />
            </Field>
          )}
        </div>

        {error && (
          <p role="alert" className="mt-3 text-[13px] text-[#E0603A]">
            {error}
          </p>
        )}

        <button
          type="submit"
          disabled={busy}
          className="mt-4 w-full rounded-2xl bg-[var(--copper)] py-3.5 text-sm font-bold text-[#1A1209] disabled:opacity-60"
        >
          {busy ? "Speichert…" : "Speichern"}
        </button>

        {editing &&
          (confirmDelete ? (
            <div className="mt-3 flex items-center justify-center gap-3 text-[13px]">
              <span className="text-[var(--text-dim)]">Wirklich löschen?</span>
              <button type="button" disabled={busy} onClick={remove} className="rounded-lg bg-[#B33A2B] px-3 py-1.5 font-semibold text-white">
                Ja, löschen
              </button>
              <button type="button" onClick={() => setConfirmDelete(false)} className="px-2 py-1.5 text-[var(--text-faint)]">
                Nein
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => setConfirmDelete(true)}
              className="mt-3 w-full text-center font-mono text-[10.5px] text-[var(--text-faint)] underline"
            >
              Eintrag löschen
            </button>
          ))}
      </form>
    </div>
  );
}
