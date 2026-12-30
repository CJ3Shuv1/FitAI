import { addDays, addMonths, makeDate, weekday, type Repeat } from "./dates";

export type Parsed = {
  titel: string;
  liste: string | null;
  wichtig: boolean;
  faellig: string | null;
  uhrzeit: string | null;
  wiederholung: Repeat | null;
};

const DAYS = ["sonntag", "montag", "dienstag", "mittwoch", "donnerstag", "freitag", "samstag"];
const DAY = `${DAYS.join("|")}|sonnabend`;
const NUM: Record<string, number> = { einem: 1, einer: 1, zwei: 2, drei: 3, vier: 4, fünf: 5, sechs: 6 };
const REPEATS: [string, Repeat][] = [
  ["täglich|jeden tag", "tag"],
  ["wöchentlich|jede woche", "woche"],
  ["monatlich|jeden monat", "monat"],
  ["jährlich|jedes jahr", "jahr"],
];

// \b kennt keine Umlaute, daher eigene Wortgrenzen
const word = (s: string) => new RegExp(`(?<![\\p{L}\\p{N}.])(?:${s})(?![\\p{L}\\p{N}])`, "iu");

/**
 * Liest aus einem Satz wie „Müll raus jeden Dienstag 18 Uhr #Haushalt !“
 * Datum, Uhrzeit, Wiederholung, Liste und Wichtigkeit. Der Rest ist der Titel.
 */
export function parseTodo(input: string, today: string): Parsed {
  let t = ` ${input} `;
  const out: Parsed = { titel: "", liste: null, wichtig: false, faellig: null, uhrzeit: null, wiederholung: null };
  const take = (re: RegExp) => {
    const m = re.exec(t);
    if (m) t = `${t.slice(0, m.index)} ${t.slice(m.index + m[0].length)}`;
    return m;
  };
  const nextWeekday = (name: string, min: number) => {
    const target = name.toLowerCase() === "sonnabend" ? 6 : DAYS.indexOf(name.toLowerCase());
    const n = (target - weekday(today) + 7) % 7;
    return addDays(today, n < min ? n + 7 : n);
  };

  const list = take(/(?<=\s)#([\p{L}\p{N}][\p{L}\p{N}_-]{0,29})(?=\s)/u);
  if (list) out.liste = list[1].replace(/_/g, " ");
  if (take(/(?<=\s)!+(?=\s)/)) out.wichtig = true;

  // „15 Uhr“, „15:30“, „um 9“; aber nicht „um 9 Euro“
  const time = [
    // „10-12 Uhr“: der Anfang zählt
    /(?<![\p{L}\p{N}.:])(?:von\s+)?([01]?\d|2[0-3])(?::([0-5]\d))?\s*(?:uhr\s*)?(?:-|–|bis)\s*(?:[01]?\d|2[0-4])(?::[0-5]\d)?\s*uhr(?![\p{L}\p{N}])/iu,
    /(?<![\p{L}\p{N}.:])(?:(?:um|ab|gegen|bis)\s+)?([01]?\d|2[0-3])(?:[:.]([0-5]\d))?\s*uhr(?![\p{L}\p{N}])/iu,
    /(?<![\p{L}\p{N}.:])(?:(?:um|ab|gegen|bis)\s+)?([01]?\d|2[0-3]):([0-5]\d)(?![\p{L}\p{N}:])/iu,
    /(?<![\p{L}\p{N}.:])um\s+([01]?\d|2[0-3])(?![\p{L}\p{N}:.,]|\s*(?:€|%|euro|prozent|grad|kilo|kg|km)(?!\p{L}))/iu,
  ];
  for (const re of time) {
    const m = take(re);
    if (m) {
      out.uhrzeit = `${m[1].padStart(2, "0")}:${m[2] ?? "00"}`;
      break;
    }
  }

  const each = take(word(`jede[nr]?\\s+(${DAY})`));
  if (each) {
    out.wiederholung = "woche";
    out.faellig = nextWeekday(each[1], 0);
  } else {
    for (const [re, repeat] of REPEATS) {
      if (take(word(re))) {
        out.wiederholung = repeat;
        break;
      }
    }
  }

  if (!out.faellig) {
    const pre = "(?:(?:bis\\s+zum|bis|am|zum|ab)\\s+)?";
    let m: RegExpExecArray | null;
    const [y] = today.split("-").map(Number);
    const dm = new RegExp(`(?<![\\p{L}\\p{N}.])${pre}(\\d{1,2})\\.\\s?(\\d{1,2})\\.(\\d{4}|\\d{2})?(?![\\p{L}\\p{N}.])`, "iu");
    const found = dm.exec(t);
    if (found) {
      const year = found[3] ? Number(found[3].length === 2 ? `20${found[3]}` : found[3]) : null;
      let date = makeDate(year ?? y, Number(found[2]), Number(found[1]));
      // Ohne Jahr ist immer der nächste solche Tag gemeint
      if (!year && (!date || date < today)) {
        for (let i = 1; i <= 8; i++) {
          date = makeDate(y + i, Number(found[2]), Number(found[1]));
          if (date) break;
        }
      }
      if (date) {
        take(dm);
        out.faellig = date;
      }
    }
    if (!out.faellig) {
      if (take(word(`${pre}übermorgen`))) out.faellig = addDays(today, 2);
      else if (take(word(`${pre}morgen`))) out.faellig = addDays(today, 1);
      else if (take(word(`${pre}heute`))) out.faellig = today;
      else if ((m = take(word(`in\\s+(\\d{1,3}|${Object.keys(NUM).join("|")})\\s+(tag|woche|monat)(?:en|n|e)?`)))) {
        const n = NUM[m[1].toLowerCase()] ?? Number(m[1]);
        const unit = m[2].toLowerCase();
        out.faellig = unit === "monat" ? addMonths(today, n) : addDays(today, unit === "woche" ? n * 7 : n);
      } else if (take(word("nächste\\s+woche"))) out.faellig = nextWeekday("montag", 1);
      else if ((m = take(word(`${pre}(?:(?:nächsten|kommenden|diesen)\\s+)?(${DAY})`)))) out.faellig = nextWeekday(m[1], 1);
    }
  }
  if ((out.wiederholung || out.uhrzeit) && !out.faellig) out.faellig = today;

  out.titel = t.replace(/\s+/g, " ").replace(/\s+([,.;:?])/g, "$1").replace(/[\s,;:]+$|^[\s,;:]+/g, "");
  // Nur „morgen“ getippt: dann ist das Wort selbst die Aufgabe
  if (!/[\p{L}\p{N}]/u.test(out.titel))
    return { titel: input.trim(), liste: null, wichtig: false, faellig: null, uhrzeit: null, wiederholung: null };
  return out;
}

/** „Milch, 6 Eier, 500 g Mehl“ → einzelne Artikel mit Menge. */
export function parseShopping(input: string): { name: string; amount: string | null }[] {
  return input
    .split(/,(?!\d)|;|\n/)
    .map((s) => s.trim())
    .filter(Boolean)
    .map((s) => {
      const m = /^(\d+(?:[.,]\d+)?\s*(?:x|(?:kg|g|ml|l|liter|stück|packungen|packung|pck|dosen|dose|flaschen|flasche|becher|bund|kisten|kiste)(?!\p{L}))?)\s+(.+)$/iu.exec(s);
      return m ? { name: m[2], amount: m[1].trim() } : { name: s, amount: null };
    });
}
