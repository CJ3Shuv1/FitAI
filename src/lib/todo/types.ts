import type { Repeat } from "./dates";

export const DEFAULT_LIST = "Alltag";
export const BIKE_LIST = "Bikes";
export const SHOPPING_LIST = "Einkauf";

export type Todo = {
  id: string;
  titel: string;
  notiz: string | null;
  liste: string;
  wichtig: boolean;
  faellig: string | null;
  /** "15:30", gesetzt = Termin */
  uhrzeit: string | null;
  wiederholung: Repeat | null;
  erledigt_am: string | null;
  /** Kommt aus dem Bereich Bikes und wird dort bearbeitet. */
  bike?: string;
};

export type TodoInput = Pick<Todo, "titel" | "notiz" | "liste" | "wichtig" | "faellig" | "uhrzeit" | "wiederholung">;
