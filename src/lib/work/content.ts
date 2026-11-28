// Berufshelfer: Inhalt (Berufshelfer.json aus dem Lern-App-Generator) und
// Suche. Der Inhalt liegt privat in Supabase Storage, nicht im Repo.

export const WORK_BUCKET = "work-docs";
export const workContentPath = (userId: string) => `${userId}/berufshelfer.json`;

export type WorkBlock = {
  /** Stabile ID aus Bereich, Kapitel und Titel — Merkliste hängt daran. */
  id: string;
  /** Darstellungsart: blk, blk-frist, blk-rechnen, blk-fragen, blk-falle, blk-guide, anm, liste */
  art: string;
  titel: string;
  titelHtml: string;
  html: string;
};
export type WorkChapter = { id: string; titel: string; unter: string; bloecke: WorkBlock[] };
export type WorkArea = { id: string; titel: string; kurz: string; kapitel: WorkChapter[] };
export type WorkContent = { app: "berufshelfer"; version: number; stand: string; bereiche: WorkArea[] };

export function isWorkContent(x: unknown): x is WorkContent {
  const c = x as WorkContent;
  return (
    !!c &&
    c.app === "berufshelfer" &&
    Array.isArray(c.bereiche) &&
    c.bereiche.every((b) => typeof b.id === "string" && Array.isArray(b.kapitel))
  );
}

// ---------- Suche ----------
export type IndexEntry = {
  block: WorkBlock;
  area: WorkArea;
  chapter: WorkChapter;
  ort: string;
  text: string;
  lc: string;
  titleLc: string;
};

const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', nbsp: " ", "#39": "'" };
export function plainText(html: string): string {
  return html
    .replace(/<(br|\/p|\/li|\/tr|\/h\d|\/summary|\/div)[^>]*>/gi, " ")
    .replace(/<[^>]+>/g, "")
    .replace(/&(amp|lt|gt|quot|nbsp|#39);/g, (_, e: string) => ENTITIES[e])
    .replace(/\s+/g, " ")
    .trim();
}

/** Für die Suche: klein, Umlaute und ß gefaltet („groesse“ findet „Größe“). */
export function fold(s: string): string {
  return s
    .toLowerCase()
    .replace(/ä/g, "ae")
    .replace(/ö/g, "oe")
    .replace(/ü/g, "ue")
    .replace(/ß/g, "ss");
}

export function buildIndex(content: WorkContent): IndexEntry[] {
  const out: IndexEntry[] = [];
  for (const area of content.bereiche)
    for (const chapter of area.kapitel)
      for (const block of chapter.bloecke) {
        const text = plainText(block.html);
        out.push({
          block,
          area,
          chapter,
          ort: `${area.titel} › ${chapter.titel}`,
          text,
          lc: fold(`${block.titel} ${text}`),
          titleLc: fold(`${block.titel} ${chapter.titel}`),
        });
      }
  return out;
}

export function search(index: IndexEntry[], query: string): IndexEntry[] {
  const words = fold(query.trim()).split(/\s+/).filter(Boolean);
  if (!words.length || words.join("").length < 2) return [];
  const hits = index.filter((e) => words.every((w) => e.lc.includes(w)));
  // Treffer im Titel zuerst, dann nach Häufigkeit des ersten Worts
  const score = (e: IndexEntry) =>
    (words.every((w) => e.titleLc.includes(w)) ? 1000 : words.some((w) => e.titleLc.includes(w)) ? 500 : 0) +
    Math.min(100, e.lc.split(words[0]).length - 1);
  return hits.map((e) => [score(e), e] as const).sort((a, b) => b[0] - a[0]).map(([, e]) => e);
}

/** Textausschnitt rund um das erste Vorkommen, für die Trefferliste. */
export function excerpt(text: string, query: string, len = 150): { before: string; match: string; after: string } {
  const word = (query.trim().split(/\s+/)[0] ?? "").toLowerCase();
  // Im Originaltext suchen (fold() ändert Längen); „ae“ auch als „ä“ probieren
  const lower = text.toLowerCase();
  let i = -1;
  let mlen = 0;
  for (const v of [word, word.replace(/ae/g, "ä").replace(/oe/g, "ö").replace(/ue/g, "ü").replace(/ss/g, "ß")]) {
    const j = v ? lower.indexOf(v) : -1;
    if (j >= 0) {
      i = j;
      mlen = v.length;
      break;
    }
  }
  if (i < 0) return { before: text.slice(0, len) + (text.length > len ? "…" : ""), match: "", after: "" };
  const start = Math.max(0, i - 60);
  const end = i + mlen + Math.max(40, len - (i - start));
  return {
    before: (start ? "…" : "") + text.slice(start, i),
    match: text.slice(i, i + mlen),
    after: text.slice(i + mlen, end) + (end < text.length ? "…" : ""),
  };
}
