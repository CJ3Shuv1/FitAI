import { makeDate } from "../todo/dates";
import { parseShopping, parseTodo, type Parsed } from "../todo/parse";

/** Wohin ein Satz aus der Eingabezeile des Launchers gehört. */
export type Target =
  | { kind: "todo"; todo: Parsed }
  | { kind: "bike"; bikeId: string; bike: string; todo: Parsed }
  | { kind: "shopping"; items: { name: string; amount: string | null }[] }
  | { kind: "event"; titel: string; von: string; bis: string }
  | { kind: "food"; text: string; kcal: number | null }
  | { kind: "weight"; kg: number }
  | { kind: "sleep"; hours: number }
  | { kind: "exercise"; name: string; weight: number | null; sets: number | null; reps: number | null }
  | { kind: "claude"; project: string | null; text: string };

export type Known = { today: string; projects: string[]; exercises: string[]; bikes: { id: string; name: string }[] };

const plain = (s: string) => s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
const num = (s: string) => Number(s.replace(",", "."));
/** \b kennt keine Umlaute */
const has = (text: string, words: string) => new RegExp(`(?<![\\p{L}\\p{N}])(?:${words})(?![\\p{L}\\p{N}])`, "iu").test(text);

const QUESTION =
  /^(was|wie|warum|wieso|weshalb|wer|wen|wem|wo|woher|wohin|wann|welche[rsnm]?|kann|kannst|könntest|soll|sollte|darf|erklär\p{L}*|schreib\p{L}*|hilf|übersetz\p{L}*|fass|fasse|recherchier\p{L}*|vergleich\p{L}*|frag|frage)(?!\p{L})/iu;

/** Themen für Projekte, deren Name nicht im Satz steht. */
const TOPICS: [string, string][] = [
  ["finan|geld|borse|depot", "geld|konto|kosten|aktien?|etf|depot|sparen|steuern?|kredit|zinsen|versicherung|gehalt|börse"],
  ["pokemon|karten|sammlung", "pokemon|pokémon|karten?|booster|psa|grading|toploader|set"],
  ["fitness|training|gym|sport", "training|trainieren|muskeln?|übung(?:en)?|protein|gym|abnehmen|kalorien"],
  ["motorrad|bike", "motorrad|bike|reifen|kette|öl|tüv|bremsen?|vergaser"],
  ["schule|lernen|studium|uni", "schule|prüfung|klausur|hausaufgaben?|lernen|referat"],
];

function pickProject(text: string, projects: string[]): string | null {
  const t = plain(text);
  const named = projects.find((p) => has(t, plain(p).replace(/[^\p{L}\p{N}]+/gu, ".")));
  if (named) return named;
  for (const [name, words] of TOPICS) {
    const p = projects.find((x) => new RegExp(name).test(plain(x)));
    if (p && has(text, words)) return p;
  }
  return projects.find((p) => plain(p) === "alltag") ?? null;
}

const TRAINING = "gym|training|trainieren|workout|krafttraining|fitnessstudio";

function withList(todo: Parsed): Parsed {
  return !todo.liste && has(todo.titel, TRAINING) ? { ...todo, liste: "Training" } : todo;
}

function food(text: string): Target {
  const kcal = /(\d{1,5})\s*(?:kcal|kalorien)/iu.exec(text);
  return { kind: "food", text, kcal: kcal ? Number(kcal[1]) : null };
}

/** „3.2. bis 7.2.“ → ganztägig von/bis */
function range(text: string, today: string): Target | null {
  const m = /(?:vom\s+)?(\d{1,2})\.\s?(\d{1,2})?\.?(\d{4})?\s*(?:bis(?:\s+zum)?|-|–)\s*(\d{1,2})\.\s?(\d{1,2})\.(\d{4})?/iu.exec(text);
  if (!m) return null;
  const titel = (text.slice(0, m.index) + " " + text.slice(m.index + m[0].length)).replace(/\s+/g, " ").replace(/^[\s,:]+|[\s,:]+$/g, "");
  const month = Number(m[5]);
  const from = Number(m[2] ?? month);
  let year = Number(m[6] ?? m[3] ?? today.slice(0, 4));
  let bis = makeDate(year, month, Number(m[4]));
  if (bis && !m[6] && !m[3] && bis < today) bis = makeDate(++year, month, Number(m[4]));
  const von = makeDate(m[3] ? Number(m[3]) : from > month ? year - 1 : year, from, Number(m[1]));
  return titel && von && bis && von <= bis ? { kind: "event", titel, von, bis } : null;
}

function shopping(text: string): Target | null {
  const items = parseShopping(text.replace(/\s+und\s+/giu, ", "))
    .map((i) => ({ ...i, name: i.name.replace(/[.!]+$/, "").trim() }))
    .filter((i) => i.name);
  return items.length ? { kind: "shopping", items } : null;
}

export function routeText(input: string, k: Known): Target {
  const text = input.trim().replace(/\s+/g, " ");
  const todo = () => withList(parseTodo(text, k.today));

  // Wer das Ziel davorschreibt, hat immer recht
  const pre = /^([\p{L}\p{N}][\p{L}\p{N} _-]{0,40}?)\s*:\s+(.+)$/u.exec(text);
  if (pre) {
    const name = plain(pre[1]);
    const rest = pre[2];
    const project = k.projects.find((p) => plain(p) === name);
    if (project) return { kind: "claude", project, text: rest };
    if (name === "claude" || name === "frage") return { kind: "claude", project: pickProject(rest, k.projects), text: rest };
    if (/^(todo|to-do|aufgabe|termin)$/.test(name)) return { kind: "todo", todo: withList(parseTodo(rest, k.today)) };
    if (/^(einkauf|einkaufen|einkaufsliste|kaufen)$/.test(name)) return shopping(rest) ?? { kind: "todo", todo: todo() };
    if (/^(essen|gegessen|ernahrung)$/.test(name)) return food(rest);
    if (/^(fruhstuck|mittagessen|mittag|abendessen|snack)$/.test(name)) return food(text);
  }
  const claude = (): Target => ({
    kind: "claude",
    project: pickProject(text, k.projects),
    text: text.replace(/^(?:frag(?:e)?\s+)?claude[,:]?\s+/iu, ""),
  });
  if (/\?$/.test(text) || /^(?:frag(?:e)?\s+)?claude(?!\p{L})./iu.test(text)) return claude();

  const span = range(text, k.today);
  if (span) return span;

  const parsed = todo();
  const dated = !!parsed.faellig && parsed.faellig !== k.today;
  if (!dated && !parsed.uhrzeit) {
    let m = /^(?:mein\s+)?(?:körper)?gewicht(?:\s+heute)?\s*:?\s*(\d{2,3}(?:[.,]\d{1,2})?)\s*(?:kg|kilo)?$|^(?:ich\s+)?wiege\s+(?:heute\s+)?(\d{2,3}(?:[.,]\d{1,2})?)\s*(?:kg|kilo)?$/iu.exec(text);
    if (m) return { kind: "weight", kg: num(m[1] ?? m[2]) };
    m = /^(?:heute\s+)?(?:ich\s+habe\s+)?(\d{1,2}(?:[.,]\d{1,2})?)\s*(?:h|std\.?|stunden?)\s+(?:geschlafen|schlaf)$|^schlaf\s*:?\s*(\d{1,2}(?:[.,]\d{1,2})?)\s*(?:h|std\.?|stunden?)?$/iu.exec(text);
    if (m && num(m[1] ?? m[2]) <= 24) return { kind: "sleep", hours: num(m[1] ?? m[2]) };

    const name = [...k.exercises].sort((a, b) => b.length - a.length).find((x) => x.trim().length > 2 && plain(text).startsWith(plain(x.trim())));
    if (name) {
      const rest = text.slice(name.trim().length);
      const kg = /(\d{1,3}(?:[.,]\d{1,2})?)\s*(?:kg|kilo)/iu.exec(rest);
      const sets = /(\d{1,2})\s*[x×]\s*(\d{1,3})(?!\s*(?:kg|kilo))/iu.exec(rest);
      if (kg || sets) return { kind: "exercise", name, weight: kg ? num(kg[1]) : null, sets: sets ? Number(sets[1]) : null, reps: sets ? Number(sets[2]) : null };
    }
    if (has(text, "gegessen|getrunken|kcal|kalorien") && !QUESTION.test(text))
      return food(text.replace(/^(?:ich\s+habe|habe|hab)\s+/iu, "").replace(/\s*(?:heute\s+)?(?:gegessen|getrunken)[.!]?$/iu, "").trim() || text);
  }

  if (!parsed.faellig) {
    const buy = /^(?:(?:ich\s+muss\s+|bitte\s+)?(?:noch\s+)?)(.+?)\s+(?:ein)?kaufen[.!]*$/iu.exec(text) ?? /^(?:kaufe?|einkaufen)\s+(.+)$/iu.exec(text) ?? /^(.+?)\s+(?:auf|zur)\s+(?:die\s+)?einkaufsliste$/iu.exec(text);
    const list = buy ? shopping(buy[1]) : text.split(",").length >= 3 && text.split(",").every((s) => s.trim().split(" ").length <= 4) ? shopping(text) : null;
    if (list) return list;
  }

  if (!parsed.uhrzeit && !parsed.wiederholung) {
    // „SV“ aus „Suzuki SV 650 N“ reicht, reine Zahlen nicht
    const hits = k.bikes.filter((b) => b.name.split(/\s+/).some((w) => w.length > 1 && /\p{L}/u.test(w) && has(text, w.replace(/[^\p{L}\p{N}]/gu, "."))));
    if (hits.length === 1) return { kind: "bike", bikeId: hits[0].id, bike: hits[0].name, todo: parsed };
  }

  if (!parsed.faellig && QUESTION.test(text)) return claude();
  return { kind: "todo", todo: parsed };
}
