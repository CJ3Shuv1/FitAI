// Rechnet nur mit Kalendertagen ("2027-01-15"), damit Zeitzonen und
// Sommerzeit keine Rolle spielen.

export const REPEAT = { tag: "täglich", woche: "wöchentlich", monat: "monatlich", jahr: "jährlich" } as const;
export type Repeat = keyof typeof REPEAT;

const berlin = new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Berlin" });
export const todayKey = () => berlin.format(new Date());

const utc = (key: string) => new Date(`${key}T00:00:00Z`);
const keyOf = (d: Date) => d.toISOString().slice(0, 10);

/** Gültiges Datum oder null (31.2. gibt es nicht). */
export function makeDate(y: number, m: number, d: number): string | null {
  const x = new Date(Date.UTC(y, m - 1, d));
  return x.getUTCFullYear() === y && x.getUTCMonth() === m - 1 && x.getUTCDate() === d ? keyOf(x) : null;
}

export function addDays(key: string, n: number) {
  const d = utc(key);
  d.setUTCDate(d.getUTCDate() + n);
  return keyOf(d);
}

/** Vom 31. aus landet der nächste Monat auf seinem letzten Tag. */
export function addMonths(key: string, n: number) {
  const d = utc(key);
  const last = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + n + 1, 0));
  last.setUTCDate(Math.min(d.getUTCDate(), last.getUTCDate()));
  return keyOf(last);
}

export const diffDays = (a: string, b: string) => Math.round((utc(a).getTime() - utc(b).getTime()) / 86400000);

/** 0 = Sonntag … 6 = Samstag */
export const weekday = (key: string) => utc(key).getUTCDay();

/** Erster Termin im Takt des Ankers, der nach heute und nach dem jetzigen Termin liegt. */
export function nextDue(repeat: Repeat, anchor: string, due: string, today: string) {
  const after = due > today ? due : today;
  if (repeat === "tag") return addDays(after, 1);
  if (repeat === "woche") return addDays(anchor, (Math.floor(diffDays(after, anchor) / 7) + 1) * 7);
  const step = repeat === "monat" ? 1 : 12;
  const a = utc(anchor);
  const b = utc(after);
  let n = Math.floor(((b.getUTCFullYear() - a.getUTCFullYear()) * 12 + b.getUTCMonth() - a.getUTCMonth()) / step);
  while (addMonths(anchor, n * step) <= after) n++;
  return addMonths(anchor, n * step);
}

const short = new Intl.DateTimeFormat("de-DE", { weekday: "short", day: "numeric", month: "numeric", timeZone: "UTC" });
const long = new Intl.DateTimeFormat("de-DE", { day: "2-digit", month: "2-digit", year: "2-digit", timeZone: "UTC" });

export function dueLabel(key: string, today: string) {
  const n = diffDays(key, today);
  if (n === 0) return "heute";
  if (n === 1) return "morgen";
  if (n === -1) return "seit gestern";
  if (n < 0) return `seit ${-n} Tagen`;
  return (n < 180 ? short : long).format(utc(key));
}
