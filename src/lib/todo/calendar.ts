import { addDays } from "./dates";
import type { Todo } from "./types";

const FREQ = { tag: "DAILY", woche: "WEEKLY", monat: "MONTHLY", jahr: "YEARLY" } as const;

/** Öffnet Google Kalender mit ausgefülltem Termin; gespeichert wird erst dort. */
export function calendarUrl(t: Todo & { faellig: string }) {
  const day = (k: string) => k.replace(/-/g, "");
  let dates = `${day(t.faellig)}/${day(addDays(t.faellig, 1))}`;
  if (t.uhrzeit) {
    const [h, m] = t.uhrzeit.split(":");
    const end = h === "23" ? { d: addDays(t.faellig, 1), h: "00" } : { d: t.faellig, h: String(Number(h) + 1).padStart(2, "0") };
    dates = `${day(t.faellig)}T${h}${m}00/${day(end.d)}T${end.h}${m}00`;
  }
  const q = new URLSearchParams({ action: "TEMPLATE", text: t.titel, dates, ctz: "Europe/Berlin" });
  if (t.notiz) q.set("details", t.notiz);
  if (t.wiederholung) q.set("recur", `RRULE:FREQ=${FREQ[t.wiederholung]}`);
  return `https://calendar.google.com/calendar/render?${q}`;
}
