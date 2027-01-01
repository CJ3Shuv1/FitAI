export const DOC_BUCKET = "documents";
export const DOC_MAX_BYTES = 25 * 1024 * 1024;
export const docPath = (userId: string, id: string) => `${userId}/${id}`;

export const DOC_KATEGORIEN = [
  "Ausweise",
  "Verträge",
  "Versicherung",
  "Finanzen & Steuer",
  "Arbeit & Schule",
  "Gesundheit",
  "Wohnen",
  "Fahrzeuge",
  "Sonstiges",
] as const;

export type Doc = {
  id: string;
  name: string;
  kategorie: string;
  datei: string;
  mime: string | null;
  bytes: number;
  /** Abgelaufen oder ersetzt: liegt unter „Alt“ statt „Aktuell“. */
  alt: boolean;
  created_at: string;
};
