// Rechenkern der Finanzen (aus dem Finanzplaner übernommen). Reine Funktionen,
// läuft auf Server (Hub, Analyse) und Client (Finanzseite) gleich.

export type Rhythmus = "monatlich" | "quartalsweise" | "halbjaehrlich" | "jaehrlich";

export type Posten = {
  id: string;
  art: "vermoegen" | "schuld";
  name: string;
  kategorie: string | null;
  betrag: number;
  zins: number | null;
  rate: number | null;
  notiz: string | null;
};

export type Wiederkehrend = {
  id: string;
  richtung: "einnahme" | "ausgabe";
  name: string;
  kategorie: string | null;
  betrag: number;
  rhythmus: Rhythmus;
  stichtag: number | null;
  start: string | null;
  ende: string | null;
  aktiv: boolean;
  quelle: "manuell" | "erkannt";
  notiz: string | null;
};

export type Verlauf = { monat: string; vermoegen: number; schulden: number };

export type FinanceData = { posten: Posten[]; wiederkehrend: Wiederkehrend[]; verlauf: Verlauf[] };

export const RHYTHMUS: Record<Rhythmus, { label: string; monate: number }> = {
  monatlich: { label: "monatlich", monate: 1 },
  quartalsweise: { label: "vierteljährlich", monate: 3 },
  halbjaehrlich: { label: "halbjährlich", monate: 6 },
  jaehrlich: { label: "jährlich", monate: 12 },
};

export const KAT_AUSGABE = ["Wohnen", "Nebenkosten und Energie", "Versicherungen", "Mobilität", "Abos und Medien", "Telefon und Internet", "Lebensmittel", "Freizeit", "Gesundheit und Sport", "Sparen und Anlage", "Sonstiges"];
export const KAT_EINNAHME = ["Gehalt", "Nebenjob", "Kindergeld und Zuschüsse", "Kapitalerträge", "Sonstiges"];
export const KAT_VERMOEGEN = ["Girokonto", "Tagesgeld", "Depot", "Bargeld", "Bausparvertrag", "Fahrzeug", "Sonstiges"];
export const KAT_SCHULD = ["Kredit", "Dispo", "Kreditkarte", "Privat geliehen", "Sonstiges"];

// ---------- Datum ----------
export function heute(): Date {
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  return d;
}
export const isoTag = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
export const monatsErster = (d: Date) => isoTag(new Date(d.getFullYear(), d.getMonth(), 1));

// ---------- Zahlen ----------
/** Liest „1.234,56“, „1234.56“, „49,99 €“ und „1.000“ (Tausenderpunkt). */
export function zahl(v: unknown): number {
  if (typeof v === "number") return v;
  let s = String(v ?? "").trim().replace(/\s|€/g, "");
  if (!s) return NaN;
  if (s.includes(",")) s = s.replace(/\./g, "").replace(",", ".");
  else if (/^-?\d{1,3}(\.\d{3})+$/.test(s)) s = s.replace(/\./g, "");
  return Number(s);
}

const eurFmt = new Intl.NumberFormat("de-DE", { style: "currency", currency: "EUR" });
const eur0Fmt = new Intl.NumberFormat("de-DE", { style: "currency", currency: "EUR", maximumFractionDigits: 0 });
const pctFmt = new Intl.NumberFormat("de-DE", { maximumFractionDigits: 1 });
export const eur = (n: number, rund = false) => (rund ? eur0Fmt : eurFmt).format(n || 0);
export const pct = (n: number) => pctFmt.format(n);

// ---------- Rechnen ----------
export const proMonat = (w: Pick<Wiederkehrend, "betrag" | "rhythmus">) =>
  (Number(w.betrag) || 0) / (RHYTHMUS[w.rhythmus] ?? RHYTHMUS.monatlich).monate;

export function aktivJetzt(w: Wiederkehrend, tag = heute()): boolean {
  if (w.aktiv === false) return false;
  const monatsEnde = isoTag(new Date(tag.getFullYear(), tag.getMonth() + 1, 0));
  if (w.start && w.start > monatsEnde) return false;
  if (w.ende && w.ende < isoTag(tag)) return false;
  return true;
}

export const istKredit = (p: Posten) => p.art === "schuld" && Number(p.rate) > 0;

export type KreditInfo = {
  K: number;
  A: number;
  i: number;
  zinsMonat: number;
  tilgung: number;
  /** Anzahl Raten bis abbezahlt; null wenn die Rate die Zinsen nicht deckt. */
  monate: number | null;
  gesamtZins: number | null;
  deckt: boolean;
  ende: Date | null;
};

/** Annuitätendarlehen: Laufzeit, Restzinsen und Aufteilung der nächsten Rate. */
export function kredit(p: Posten, tag = heute()): KreditInfo {
  const K = Number(p.betrag) || 0;
  const A = Number(p.rate) || 0;
  const i = (Number(p.zins) || 0) / 100 / 12;
  const zinsMonat = K * i;
  const tilgung = A - zinsMonat;
  let monate: number | null = null;
  let gesamtZins: number | null = null;
  let deckt = true;
  if (K <= 0) monate = 0;
  else if (A <= zinsMonat) deckt = false;
  else if (i === 0) monate = Math.ceil(K / A);
  else monate = Math.ceil(-Math.log(1 - (i * K) / A) / Math.log(1 + i));
  if (monate !== null) {
    let rest = K;
    let z = 0;
    for (let m = 0; m < monate && rest > 0.005; m++) {
      const zi = rest * i;
      z += zi;
      rest = rest + zi - Math.min(A, rest + zi);
    }
    gesamtZins = z;
  }
  const ende = monate !== null ? new Date(tag.getFullYear(), tag.getMonth() + monate, 1) : null;
  return { K, A, i, zinsMonat, tilgung, monate, gesamtZins, deckt, ende };
}

export function tilgungsplan(p: Posten, n: number, tag = heute()) {
  const k = kredit(p, tag);
  const zeilen: { datum: Date; zins: number; tilgung: number; rest: number }[] = [];
  let rest = k.K;
  for (let m = 1; m <= n && rest > 0.005; m++) {
    const z = rest * k.i;
    const t = Math.min(k.A - z, rest);
    rest -= t;
    zeilen.push({ datum: new Date(tag.getFullYear(), tag.getMonth() + m, 1), zins: z, tilgung: t, rest: Math.max(0, rest) });
  }
  return zeilen;
}

/** Nächster Fälligkeitstag ab heute, oder null ohne Stichtag. */
export function naechsteFaelligkeit(w: Wiederkehrend, tag = heute()): Date | null {
  if (!w.stichtag) return null;
  const step = (RHYTHMUS[w.rhythmus] ?? RHYTHMUS.monatlich).monate;
  const basis = w.start ? new Date(w.start + "T00:00:00") : new Date(tag.getFullYear(), tag.getMonth(), 1);
  for (let k = 0; k < 40; k++) {
    const m = new Date(basis.getFullYear(), basis.getMonth() + k * step, 1);
    const t = Math.min(w.stichtag, new Date(m.getFullYear(), m.getMonth() + 1, 0).getDate());
    const d = new Date(m.getFullYear(), m.getMonth(), t);
    if (d >= tag) return d;
  }
  return null;
}

export type Kennzahlen = {
  einnahmen: number;
  fix: number;
  raten: number;
  ausgaben: number;
  frei: number;
  vermoegen: number;
  schulden: number;
  netto: number;
  ekQuote: number | null;
  sparquote: number | null;
  nachKategorie: [string, number][];
  termine: { d: Date; w: Wiederkehrend }[];
};

export function kennzahlen(daten: FinanceData, tag = heute()): Kennzahlen {
  const w = daten.wiederkehrend.filter((x) => aktivJetzt(x, tag));
  const einnahmen = w.filter((x) => x.richtung === "einnahme").reduce((s, x) => s + proMonat(x), 0);
  const fix = w.filter((x) => x.richtung === "ausgabe").reduce((s, x) => s + proMonat(x), 0);
  const raten = daten.posten.filter(istKredit).reduce((s, p) => s + (Number(p.rate) || 0), 0);
  const ausgaben = fix + raten;
  const vermoegen = daten.posten.filter((p) => p.art === "vermoegen").reduce((s, p) => s + (Number(p.betrag) || 0), 0);
  const schulden = daten.posten.filter((p) => p.art === "schuld").reduce((s, p) => s + (Number(p.betrag) || 0), 0);
  const nach: Record<string, number> = {};
  for (const x of w.filter((x) => x.richtung === "ausgabe")) {
    const k = x.kategorie || "Sonstiges";
    nach[k] = (nach[k] ?? 0) + proMonat(x);
  }
  if (raten) nach["Kreditraten"] = (nach["Kreditraten"] ?? 0) + raten;
  const termine = w
    .map((x) => ({ d: naechsteFaelligkeit(x, tag), w: x }))
    .filter((t): t is { d: Date; w: Wiederkehrend } => t.d !== null)
    .sort((a, b) => a.d.getTime() - b.d.getTime());
  return {
    einnahmen,
    fix,
    raten,
    ausgaben,
    frei: einnahmen - ausgaben,
    vermoegen,
    schulden,
    netto: vermoegen - schulden,
    ekQuote: vermoegen > 0 ? ((vermoegen - schulden) / vermoegen) * 100 : null,
    sparquote: einnahmen > 0 ? ((einnahmen - ausgaben) / einnahmen) * 100 : null,
    nachKategorie: Object.entries(nach).sort((a, b) => b[1] - a[1]),
    termine,
  };
}

// ---------- Zeilen aus der Datenbank (numeric kommt als String) ----------
const num = (v: unknown) => (v === null || v === undefined || v === "" ? null : Number(v));

export function rowToPosten(r: Record<string, unknown>): Posten {
  return {
    id: String(r.id),
    art: r.art === "schuld" ? "schuld" : "vermoegen",
    name: String(r.name ?? ""),
    kategorie: (r.kategorie as string) ?? null,
    betrag: Number(r.betrag) || 0,
    zins: num(r.zins),
    rate: num(r.rate),
    notiz: (r.notiz as string) ?? null,
  };
}

export function rowToWiederkehrend(r: Record<string, unknown>): Wiederkehrend {
  const rh = String(r.rhythmus) as Rhythmus;
  return {
    id: String(r.id),
    richtung: r.richtung === "einnahme" ? "einnahme" : "ausgabe",
    name: String(r.name ?? ""),
    kategorie: (r.kategorie as string) ?? null,
    betrag: Number(r.betrag) || 0,
    rhythmus: RHYTHMUS[rh] ? rh : "monatlich",
    stichtag: num(r.stichtag),
    start: (r.start as string) ?? null,
    ende: (r.ende as string) ?? null,
    aktiv: r.aktiv !== false,
    quelle: r.quelle === "erkannt" ? "erkannt" : "manuell",
    notiz: (r.notiz as string) ?? null,
  };
}

export function rowToVerlauf(r: Record<string, unknown>): Verlauf {
  return { monat: String(r.monat), vermoegen: Number(r.vermoegen) || 0, schulden: Number(r.schulden) || 0 };
}
