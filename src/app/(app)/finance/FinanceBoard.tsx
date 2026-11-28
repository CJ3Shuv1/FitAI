"use client";

import { useCallback, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
  RHYTHMUS,
  aktivJetzt,
  eur,
  heute,
  istKredit,
  kennzahlen,
  kredit,
  pct,
  proMonat,
  tilgungsplan,
  type FinanceData,
  type Posten,
} from "@/lib/finance/calc";
import { useAmountsHidden } from "@/lib/finance/hidden";
import { importFinanzplanerBackup } from "./actions";
import FinanceForm, { type FormTarget } from "./FinanceForm";

type Tab = "ueberblick" | "fix" | "bilanz" | "kredite";
const TABS: [Tab, string][] = [
  ["ueberblick", "Überblick"],
  ["fix", "Fixkosten"],
  ["bilanz", "Vermögen"],
  ["kredite", "Kredite"],
];

const card = "rounded-2xl border border-[var(--hairline)] bg-[var(--surface)] p-3.5";
const cardTitle = "mb-2 font-mono text-[10.5px] uppercase tracking-[0.12em] text-[var(--text-faint)]";
const ghostBtn =
  "rounded-xl border border-dashed border-[var(--hairline)] px-3 py-2.5 text-sm text-[var(--text-faint)] hover:text-[var(--text)]";

function Money({ value, hidden, sign, round }: { value: number; hidden: boolean; sign?: boolean; round?: boolean }) {
  if (hidden) return <span className="tracking-widest text-[var(--text-faint)]">•••</span>;
  const color = sign ? (value < 0 ? "text-[#E0603A]" : "text-[var(--good)]") : "";
  return <span className={`tabular-nums ${color}`}>{eur(value, round)}</span>;
}

export default function FinanceBoard({ data }: { data: FinanceData }) {
  const router = useRouter();
  const [tab, setTab] = useState<Tab>("ueberblick");
  const [form, setForm] = useState<FormTarget | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [planOpen, setPlanOpen] = useState<Record<string, boolean>>({});
  const [hidden, setHidden] = useAmountsHidden();
  const importRef = useRef<HTMLInputElement>(null);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(null), msg.length > 50 ? 4500 : 2200);
  }, []);
  const closeForm = useCallback(() => setForm(null), []);

  const k = useMemo(() => kennzahlen(data), [data]);
  const leer = !data.posten.length && !data.wiederkehrend.length;

  async function importBackup(file: File) {
    const hasData = !leer;
    if (hasData && !confirm("Die Sicherung ersetzt alle Finanzeinträge, die gerade hier stehen. Fortfahren?")) return;
    const result = await importFinanzplanerBackup(await file.text());
    if ("error" in result) showToast(result.error);
    else {
      showToast(`Sicherung übernommen: ${result.count} Einträge`);
      router.refresh();
    }
  }


  return (
    <div className="pb-16">
      <div className="mb-3 flex items-start justify-between gap-3">
        <div>
          <h1 className="text-3xl font-extrabold uppercase tracking-tight">Finanzen</h1>
          <p className="text-sm text-[var(--text-dim)]">Was reinkommt, was rausgeht und was dir gehört.</p>
        </div>
        <div className="flex shrink-0 gap-1.5">
          <button
            onClick={() => setHidden(!hidden)}
            aria-pressed={hidden}
            title={hidden ? "Beträge zeigen" : "Beträge verbergen"}
            aria-label={hidden ? "Beträge zeigen" : "Beträge verbergen"}
            className="h-10 w-10 rounded-xl border border-[var(--hairline)] bg-[var(--surface)] text-base"
          >
            {hidden ? "🙈" : "👁"}
          </button>
          <button
            onClick={() => importRef.current?.click()}
            title="Sicherung aus dem Finanzplaner übernehmen"
            aria-label="Sicherung aus dem Finanzplaner übernehmen"
            className="h-10 w-10 rounded-xl border border-[var(--hairline)] bg-[var(--surface)] text-base"
          >
            ⤓
          </button>
          <input
            ref={importRef}
            type="file"
            accept=".json,application/json"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0];
              e.target.value = "";
              if (f) importBackup(f);
            }}
          />
        </div>
      </div>

      {/* Kennzahlen */}
      <div className="mb-3 grid grid-cols-2 gap-2">
        <div className={`${card} col-span-2 flex items-end justify-between`}>
          <div>
            <div className={cardTitle}>Frei verfügbar im Monat</div>
            <div className="text-[28px] font-black leading-none tracking-tight">
              <Money hidden={hidden} value={k.frei} sign />
            </div>
          </div>
          <div className="text-right text-[12px] text-[var(--text-dim)]">
            {k.sparquote !== null ? (
              <>
                Sparquote
                <div className="text-base font-bold text-[var(--text)]">{hidden ? "••" : `${pct(k.sparquote)} %`}</div>
              </>
            ) : (
              "Einnahmen fehlen noch"
            )}
          </div>
        </div>
        <div className={card}>
          <div className={cardTitle}>Einnahmen / Monat</div>
          <div className="text-lg font-bold">
            <Money hidden={hidden} value={k.einnahmen} />
          </div>
        </div>
        <div className={card}>
          <div className={cardTitle}>Ausgaben / Monat</div>
          <div className="text-lg font-bold">
            <Money hidden={hidden} value={k.ausgaben} />
          </div>
          {k.raten > 0 && (
            <div className="text-[11px] text-[var(--text-faint)]">
              davon Raten <Money hidden={hidden} value={k.raten} />
            </div>
          )}
        </div>
        <div className={`${card} col-span-2 flex items-center justify-between`}>
          <div>
            <div className={cardTitle}>Nettovermögen</div>
            <div className="text-lg font-bold">
              <Money hidden={hidden} value={k.netto} sign />
            </div>
          </div>
          {k.ekQuote !== null && (
            <div className="text-right text-[12px] text-[var(--text-dim)]">
              Eigenkapitalquote
              <div className="text-base font-bold text-[var(--text)]">{hidden ? "••" : `${pct(k.ekQuote)} %`}</div>
            </div>
          )}
        </div>
      </div>

      {/* Reiter */}
      <div role="tablist" className="mb-3 flex gap-1 rounded-xl border border-[var(--hairline)] bg-[var(--surface)] p-1">
        {TABS.map(([id, label]) => (
          <button
            key={id}
            role="tab"
            aria-selected={tab === id}
            onClick={() => setTab(id)}
            className={`flex-1 rounded-lg py-2 text-[12.5px] font-semibold ${
              tab === id ? "bg-[var(--surface-raised)] text-[var(--text)]" : "text-[var(--text-faint)]"
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      <div role="tabpanel" className="space-y-2.5">
        {tab === "ueberblick" &&
          (leer ? (
            <div className="rounded-2xl border border-dashed border-[var(--hairline)] p-5 text-center">
              <div className="mb-1 text-base font-bold">Leg los mit deinen Zahlen</div>
              <p className="mb-4 text-[13px] text-[var(--text-faint)]">
                Trag zuerst dein Gehalt und deine festen Kosten ein (Miete, Handy, Versicherungen, Abos). Dann siehst du
                sofort, was dir jeden Monat frei bleibt. Danach Konten und Schulden für dein Nettovermögen. Hast du schon
                eine Sicherung aus dem Finanzplaner? Oben über ⤓ übernehmen.
              </p>
              <div className="flex flex-wrap justify-center gap-2">
                <button
                  onClick={() => setForm({ kind: "wiederkehrend", richtung: "einnahme" })}
                  className="rounded-xl bg-[var(--copper)] px-4 py-2.5 text-sm font-bold text-[#1A1209]"
                >
                  Einnahme eintragen
                </button>
                <button onClick={() => setForm({ kind: "wiederkehrend", richtung: "ausgabe" })} className={ghostBtn}>
                  Fixkosten eintragen
                </button>
                <button onClick={() => setForm({ kind: "posten", art: "vermoegen" })} className={ghostBtn}>
                  Konto eintragen
                </button>
              </div>
            </div>
          ) : (
            <>
              <section className={card}>
                <h2 className={cardTitle}>Wohin dein Geld im Monat geht</h2>
                {k.nachKategorie.length ? (
                  <ul className="space-y-2">
                    {k.nachKategorie.map(([name, v]) => {
                      const max = k.nachKategorie[0][1] || 1;
                      return (
                        <li key={name}>
                          <div className="flex justify-between text-[13px]">
                            <span>{name}</span>
                            <span className="text-[var(--text-dim)]">
                              <Money hidden={hidden} value={v} />
                              {!hidden && k.ausgaben > 0 && (
                                <span className="ml-1.5 text-[11px] text-[var(--text-faint)]">{pct((v / k.ausgaben) * 100)} %</span>
                              )}
                            </span>
                          </div>
                          <div className="mt-1 h-1.5 overflow-hidden rounded bg-[var(--surface-raised)]">
                            <div className="h-full rounded bg-[var(--copper)]" style={{ width: `${Math.max(2, (v / max) * 100)}%` }} />
                          </div>
                        </li>
                      );
                    })}
                  </ul>
                ) : (
                  <p className="text-[13px] text-[var(--text-faint)]">Noch keine Ausgaben eingetragen.</p>
                )}
                <p className="mt-2 text-[11px] text-[var(--text-faint)]">Jährliches zählt mit einem Zwölftel.</p>
              </section>

              <section className={card}>
                <h2 className={cardTitle}>Die nächsten 31 Tage</h2>
                <Termine k={k} hidden={hidden} />
              </section>

              <section className={card}>
                <h2 className={cardTitle}>Nettovermögen im Verlauf</h2>
                <VerlaufChart data={data} hidden={hidden} />
              </section>
            </>
          ))}

        {tab === "fix" && (
          <>
            {(["einnahme", "ausgabe"] as const).map((richtung) => {
              const liste = data.wiederkehrend
                .filter((w) => w.richtung === richtung)
                .sort((a, b) => proMonat(b) - proMonat(a));
              const summe = liste.filter((w) => aktivJetzt(w)).reduce((s, w) => s + proMonat(w), 0);
              return (
                <section key={richtung} className={card}>
                  <div className="mb-2 flex items-baseline justify-between">
                    <h2 className={cardTitle}>{richtung === "einnahme" ? "Einnahmen" : "Fixkosten und Abos"}</h2>
                    <span className="text-sm font-bold">
                      <Money hidden={hidden} value={summe} /> <span className="text-[11px] font-normal text-[var(--text-faint)]">/ Monat</span>
                    </span>
                  </div>
                  {liste.length ? (
                    <ul className="divide-y divide-[var(--hairline)]">
                      {liste.map((w) => (
                        <li key={w.id}>
                          <button
                            onClick={() => setForm({ kind: "wiederkehrend", row: w, richtung })}
                            className={`flex w-full items-center gap-3 py-2.5 text-left ${aktivJetzt(w) ? "" : "opacity-45"}`}
                          >
                            <span className="min-w-0 flex-1">
                              <span className="block truncate text-sm font-semibold">{w.name}</span>
                              <span className="block truncate text-[11.5px] text-[var(--text-faint)]">
                                {[
                                  w.kategorie,
                                  RHYTHMUS[w.rhythmus].label,
                                  w.stichtag ? `am ${w.stichtag}.` : null,
                                  aktivJetzt(w) ? null : "inaktiv",
                                ]
                                  .filter(Boolean)
                                  .join(" · ")}
                              </span>
                            </span>
                            <span className="shrink-0 text-right text-sm">
                              <Money hidden={hidden} value={proMonat(w)} />
                              {w.rhythmus !== "monatlich" && (
                                <span className="block text-[10.5px] text-[var(--text-faint)]">
                                  <Money hidden={hidden} value={w.betrag} /> {RHYTHMUS[w.rhythmus].label}
                                </span>
                              )}
                            </span>
                          </button>
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p className="pb-1 text-[13px] text-[var(--text-faint)]">Noch nichts eingetragen.</p>
                  )}
                  <button onClick={() => setForm({ kind: "wiederkehrend", richtung })} className={`${ghostBtn} mt-2 w-full`}>
                    + {richtung === "einnahme" ? "Einnahme" : "Fixkosten"} hinzufügen
                  </button>
                </section>
              );
            })}
            <p className="px-1 text-[11.5px] text-[var(--text-faint)]">
              Kreditraten trägst du unter „Kredite“ ein, sie zählen automatisch zu den Ausgaben. So wird nichts doppelt
              gerechnet.
            </p>
          </>
        )}

        {tab === "bilanz" && (
          <>
            {(["vermoegen", "schuld"] as const).map((art) => {
              const liste = data.posten.filter((p) => p.art === art);
              const summe = art === "vermoegen" ? k.vermoegen : k.schulden;
              return (
                <section key={art} className={card}>
                  <div className="mb-2 flex items-baseline justify-between">
                    <h2 className={cardTitle}>{art === "vermoegen" ? "Vermögen (Aktiva)" : "Schulden (Passiva)"}</h2>
                    <span className="text-sm font-bold">
                      <Money hidden={hidden} value={summe} />
                    </span>
                  </div>
                  {liste.length ? (
                    <ul className="divide-y divide-[var(--hairline)]">
                      {liste.map((p) => (
                        <li key={p.id}>
                          <button
                            onClick={() => setForm({ kind: "posten", row: p, art, kredit: istKredit(p) })}
                            className="flex w-full items-center gap-3 py-2.5 text-left"
                          >
                            <span className="min-w-0 flex-1">
                              <span className="block truncate text-sm font-semibold">{p.name}</span>
                              {(p.kategorie || istKredit(p)) && (
                                <span className="block truncate text-[11.5px] text-[var(--text-faint)]">
                                  {[p.kategorie !== p.name ? p.kategorie : null, istKredit(p) && p.kategorie !== "Kredit" ? "Kredit" : null]
                                    .filter(Boolean)
                                    .join(" · ")}
                                </span>
                              )}
                            </span>
                            <span className="shrink-0 text-sm">
                              <Money hidden={hidden} value={p.betrag} />
                            </span>
                          </button>
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p className="pb-1 text-[13px] text-[var(--text-faint)]">Noch nichts eingetragen.</p>
                  )}
                  <button onClick={() => setForm({ kind: "posten", art })} className={`${ghostBtn} mt-2 w-full`}>
                    + {art === "vermoegen" ? "Vermögen" : "Schuld"} hinzufügen
                  </button>
                </section>
              );
            })}
            <section className={`${card} flex items-center justify-between`}>
              <span className="text-[13px] text-[var(--text-dim)]">Eigenkapital = Vermögen − Schulden</span>
              <span className="text-lg font-bold">
                <Money hidden={hidden} value={k.netto} sign />
              </span>
            </section>
            {k.netto < 0 && !hidden && (
              <p className="px-1 text-[11.5px] text-[var(--text-faint)]">
                Das Eigenkapital ist negativ: Die Schulden sind höher als das Vermögen.
              </p>
            )}
          </>
        )}

        {tab === "kredite" && (
          <>
            {data.posten.filter((p) => p.art === "schuld").length === 0 ? (
              <div className="rounded-2xl border border-dashed border-[var(--hairline)] p-5 text-center">
                <div className="mb-1 text-base font-bold">Keine Kredite eingetragen</div>
                <p className="mb-4 text-[13px] text-[var(--text-faint)]">
                  Trag einen Kredit mit Restschuld, Zins und Rate ein. Dann siehst du, wann er abbezahlt ist, wie viel Zins du
                  noch zahlst und wie sich jede Rate aufteilt.
                </p>
                <button
                  onClick={() => setForm({ kind: "posten", art: "schuld", kredit: true })}
                  className="rounded-xl bg-[var(--copper)] px-4 py-2.5 text-sm font-bold text-[#1A1209]"
                >
                  Kredit eintragen
                </button>
              </div>
            ) : (
              data.posten
                .filter((p) => p.art === "schuld")
                .map((p) => (
                  <KreditKarte
                    key={p.id}
                    p={p}
                    hidden={hidden}
                    open={!!planOpen[p.id]}
                    onToggle={() => setPlanOpen((s) => ({ ...s, [p.id]: !s[p.id] }))}
                    onEdit={() => setForm({ kind: "posten", row: p, art: "schuld", kredit: true })}
                  />
                ))
            )}
            {data.posten.some((p) => p.art === "schuld") && (
              <button onClick={() => setForm({ kind: "posten", art: "schuld", kredit: true })} className={`${ghostBtn} w-full`}>
                + Kredit hinzufügen
              </button>
            )}
          </>
        )}
      </div>

      {form && (
        <FinanceForm
          key={JSON.stringify([form.kind, form.row?.id ?? "neu"])}
          target={form}
          onClose={closeForm}
          onSaved={() => {
            setForm(null);
            router.refresh();
          }}
          showToast={showToast}
        />
      )}

      {toast && (
        <div
          role="status"
          className="fixed bottom-6 left-1/2 z-[60] max-w-[90vw] -translate-x-1/2 rounded-full border border-[var(--hairline)] bg-[var(--surface-raised)] px-4 py-2.5 text-center text-[12.5px]"
        >
          {toast}
        </div>
      )}
    </div>
  );
}

function Termine({ k, hidden }: { k: ReturnType<typeof kennzahlen>; hidden: boolean }) {
  const h = heute().getTime();
  const termine = k.termine.filter((t) => (t.d.getTime() - h) / 86400000 <= 31).slice(0, 8);
  if (!termine.length) {
    return (
      <p className="text-[13px] text-[var(--text-faint)]">
        Trag bei Fixkosten und Einnahmen einen Tag im Monat ein, dann erscheinen hier die nächsten Abbuchungen und
        Gutschriften.
      </p>
    );
  }
  return (
    <ul className="space-y-1.5">
      {termine.map((t) => (
        <li key={t.w.id + t.d.toISOString()} className="flex items-center gap-3 text-[13px]">
          <span className="w-12 shrink-0 font-mono text-[11px] text-[var(--text-faint)]">
            {t.d.toLocaleDateString("de-DE", { day: "2-digit", month: "2-digit" })}
          </span>
          <span className="min-w-0 flex-1 truncate">{t.w.name}</span>
          <Money value={t.w.richtung === "einnahme" ? t.w.betrag : -t.w.betrag} hidden={hidden} sign />
        </li>
      ))}
    </ul>
  );
}

function VerlaufChart({ data, hidden }: { data: FinanceData; hidden: boolean }) {
  const v = data.verlauf.slice(-12);
  if (v.length < 2) {
    return (
      <p className="text-[13px] text-[var(--text-faint)]">
        Der Verlauf füllt sich von selbst: Jeden Monat, in dem du Vermögen oder Schulden änderst, wird der Stand gemerkt.
      </p>
    );
  }
  const werte = v.map((x) => x.vermoegen - x.schulden);
  const min = Math.min(0, ...werte);
  const max = Math.max(0, ...werte);
  const span = max - min || 1;
  const W = 320;
  const H = 120;
  const bw = W / werte.length;
  const y = (val: number) => 6 + (H - 28) * (1 - (val - min) / span);
  const null0 = y(0);
  const monat = (iso: string) => new Date(iso + "T00:00:00").toLocaleDateString("de-DE", { month: "short" });
  return (
    <>
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full" role="img" aria-label={`Nettovermögen der letzten ${v.length} Monate`}>
        <line x1={0} x2={W} y1={null0} y2={null0} stroke="var(--hairline)" />
        {werte.map((val, i) => {
          const top = Math.min(y(val), null0);
          const h = Math.max(1.5, Math.abs(y(val) - null0));
          return (
            <rect
              key={v[i].monat}
              x={i * bw + bw * 0.2}
              y={hidden ? null0 - 1.5 : top}
              width={bw * 0.6}
              height={hidden ? 1.5 : h}
              rx={2.5}
              fill={val < 0 ? "#E0603A" : i === werte.length - 1 ? "var(--copper)" : "var(--steel)"}
            >
              <title>{`${monat(v[i].monat)}: ${hidden ? "verborgen" : eur(val)}`}</title>
            </rect>
          );
        })}
        {v.map((x, i) => (
          <text key={x.monat} x={i * bw + bw / 2} y={H - 6} textAnchor="middle" fontSize="9" fill="var(--text-faint)">
            {monat(x.monat)}
          </text>
        ))}
      </svg>
      <p className="mt-1 text-[12px] text-[var(--text-dim)]">
        Zum Vormonat: <Money value={werte[werte.length - 1] - werte[werte.length - 2]} hidden={hidden} sign />
      </p>
    </>
  );
}

function KreditKarte({
  p,
  hidden,
  open,
  onToggle,
  onEdit,
}: {
  p: Posten;
  hidden: boolean;
  open: boolean;
  onToggle: () => void;
  onEdit: () => void;
}) {
  if (!istKredit(p)) {
    return (
      <section className={card}>
        <div className="flex items-baseline justify-between">
          <button onClick={onEdit} className="text-sm font-bold underline-offset-2 hover:underline">
            {p.name}
          </button>
          <Money value={p.betrag} hidden={hidden} />
        </div>
        <p className="mt-1 text-[12.5px] text-[var(--text-faint)]">
          Ohne Rate ist das kein Ratenkredit. Trag Zins und Rate ein, dann rechnet die Seite Laufzeit und Zinsen aus.{" "}
          <button onClick={onEdit} className="text-[var(--copper)] underline">
            Jetzt ergänzen
          </button>
        </p>
      </section>
    );
  }
  const k = kredit(p);
  const plan = open ? tilgungsplan(p, 12) : [];
  return (
    <section className={card}>
      <div className="mb-2 flex items-baseline justify-between">
        <button onClick={onEdit} className="text-sm font-bold underline-offset-2 hover:underline">
          {p.name}
        </button>
        <span className="text-[12px] text-[var(--text-faint)]">{pct(p.zins ?? 0)} % p. a.</span>
      </div>
      <dl className="grid grid-cols-2 gap-2 text-[13px]">
        <div>
          <dt className="text-[11px] text-[var(--text-faint)]">Restschuld</dt>
          <dd className="font-bold">
            <Money value={k.K} hidden={hidden} />
          </dd>
        </div>
        <div>
          <dt className="text-[11px] text-[var(--text-faint)]">Rate im Monat</dt>
          <dd className="font-bold">
            <Money value={k.A} hidden={hidden} />
          </dd>
          {!hidden && (
            <dd className="text-[10.5px] text-[var(--text-faint)]">
              Zins {eur(k.zinsMonat)} · Tilgung {eur(Math.max(0, k.tilgung))}
            </dd>
          )}
        </div>
        <div>
          <dt className="text-[11px] text-[var(--text-faint)]">Abbezahlt</dt>
          <dd className={`font-bold ${k.deckt ? "" : "text-[#E0603A]"}`}>
            {k.deckt
              ? k.monate === 0
                ? "erledigt"
                : k.ende!.toLocaleDateString("de-DE", { month: "long", year: "numeric" })
              : "nie"}
          </dd>
          <dd className="text-[10.5px] text-[var(--text-faint)]">
            {k.deckt && k.monate ? `noch ${k.monate} Raten (${pct(k.monate / 12)} Jahre)` : k.deckt ? "" : "Rate deckt nicht einmal die Zinsen"}
          </dd>
        </div>
        <div>
          <dt className="text-[11px] text-[var(--text-faint)]">Zinsen bis zum Ende</dt>
          <dd className="font-bold">{k.gesamtZins !== null ? <Money value={k.gesamtZins} hidden={hidden} /> : "–"}</dd>
        </div>
      </dl>
      {k.deckt && !!k.monate && (
        <>
          <button onClick={onToggle} aria-expanded={open} className="mt-2.5 text-[12.5px] font-semibold text-[var(--copper)]">
            {open ? "Tilgungsplan ausblenden" : "Tilgungsplan der nächsten 12 Raten"}
          </button>
          {open && (
            <div className="mt-2 overflow-x-auto">
              <table className="w-full text-[12px] tabular-nums">
                <thead>
                  <tr className="text-left text-[10.5px] text-[var(--text-faint)]">
                    <th className="py-1 font-semibold">Rate</th>
                    <th className="py-1 text-right font-semibold">Zins</th>
                    <th className="py-1 text-right font-semibold">Tilgung</th>
                    <th className="py-1 text-right font-semibold">Rest</th>
                  </tr>
                </thead>
                <tbody>
                  {plan.map((z) => (
                    <tr key={z.datum.toISOString()} className="border-t border-[var(--hairline)]">
                      <td className="py-1">{z.datum.toLocaleDateString("de-DE", { month: "short", year: "2-digit" })}</td>
                      <td className="py-1 text-right">
                        <Money value={z.zins} hidden={hidden} />
                      </td>
                      <td className="py-1 text-right">
                        <Money value={z.tilgung} hidden={hidden} />
                      </td>
                      <td className="py-1 text-right">
                        <Money value={z.rest} hidden={hidden} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <p className="mt-1.5 text-[11px] text-[var(--text-faint)]">
                Annuitätendarlehen: Die Rate bleibt gleich, der Zinsanteil sinkt, der Tilgungsanteil steigt.
              </p>
            </div>
          )}
        </>
      )}
    </section>
  );
}
