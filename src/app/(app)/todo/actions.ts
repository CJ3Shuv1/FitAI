"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { REPEAT, nextDue, todayKey } from "@/lib/todo/dates";
import { parseShopping } from "@/lib/todo/parse";
import { BIKE_LIST, DEFAULT_LIST, SHOPPING_LIST, type TodoInput } from "@/lib/todo/types";

type Result = { ok: true } | { error: string };

async function requireUser() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) throw new Error("Nicht angemeldet");
  return { supabase, uid: user.id };
}

function done(error: { message: string } | null): Result {
  if (error) return { error: "Speichern fehlgeschlagen: " + error.message };
  revalidatePath("/todo");
  revalidatePath("/hub");
  return { ok: true };
}

const text = (v: unknown, max: number) => (typeof v === "string" && v.trim() ? v.trim().slice(0, max) : null);
const match = (v: unknown, re: RegExp) => (typeof v === "string" && re.test(v) ? v : null);

export async function saveTodo(id: string | null, input: TodoInput): Promise<Result> {
  const { supabase, uid } = await requireUser();
  const titel = text(input.titel, 200);
  if (!titel) return { error: "Bitte gib eine Aufgabe ein." };
  const faellig = match(input.faellig, /^\d{4}-\d{2}-\d{2}$/);
  const repeat = faellig && input.wiederholung && Object.hasOwn(REPEAT, input.wiederholung) ? input.wiederholung : null;
  const liste = text(input.liste, 30) ?? DEFAULT_LIST;
  const row = {
    titel,
    notiz: text(input.notiz, 1000),
    // Diese beiden Namen gehören den anderen Bereichen
    liste: [BIKE_LIST, SHOPPING_LIST].some((l) => l.toLowerCase() === liste.toLowerCase()) ? DEFAULT_LIST : liste,
    wichtig: input.wichtig === true,
    faellig,
    uhrzeit: faellig ? match(input.uhrzeit, /^([01]\d|2[0-3]):[0-5]\d$/) : null,
    wiederholung: repeat,
    anker: repeat ? faellig : null,
  };
  const { error } = id
    ? await supabase.from("todos").update(row).eq("id", id).eq("user_id", uid)
    : await supabase.from("todos").insert({ ...row, user_id: uid });
  return done(error);
}

/** Wiederkehrendes rückt auf den nächsten Termin, alles andere wird abgehakt. */
export async function completeTodo(id: string, bike: boolean): Promise<Result> {
  const { supabase, uid } = await requireUser();
  const erledigt = { erledigt_am: new Date().toISOString() };
  if (bike) {
    const { error } = await supabase.from("bike_tasks").update(erledigt).eq("id", id).eq("user_id", uid);
    revalidatePath("/bikes");
    return done(error);
  }
  const { data: t, error } = await supabase
    .from("todos")
    .select("wiederholung, anker, faellig")
    .eq("id", id)
    .eq("user_id", uid)
    .maybeSingle();
  if (error || !t) return done(error ?? { message: "Aufgabe nicht gefunden." });
  const change = t.wiederholung ? { faellig: nextDue(t.wiederholung, t.anker, t.faellig, todayKey()) } : erledigt;
  const { error: failed } = await supabase.from("todos").update(change).eq("id", id).eq("user_id", uid);
  return done(failed);
}

/** Nimmt das Abhaken zurück; faellig ist der Termin von vorher. */
export async function reopenTodo(id: string, bike: boolean, faellig: string | null): Promise<Result> {
  const { supabase, uid } = await requireUser();
  const change = bike ? { erledigt_am: null } : { erledigt_am: null, faellig: match(faellig, /^\d{4}-\d{2}-\d{2}$/) };
  const { error } = await supabase
    .from(bike ? "bike_tasks" : "todos")
    .update(change)
    .eq("id", id)
    .eq("user_id", uid);
  if (bike) revalidatePath("/bikes");
  return done(error);
}

export async function moveTodo(id: string, bike: boolean, faellig: string): Promise<Result> {
  const { supabase, uid } = await requireUser();
  const day = match(faellig, /^\d{4}-\d{2}-\d{2}$/);
  if (!day) return { error: "Datum ungültig." };
  const { error } = await supabase
    .from(bike ? "bike_tasks" : "todos")
    .update({ faellig: day })
    .eq("id", id)
    .eq("user_id", uid);
  if (bike) revalidatePath("/bikes");
  return done(error);
}

export async function deleteTodo(id: string): Promise<Result> {
  const { supabase, uid } = await requireUser();
  const { error } = await supabase.from("todos").delete().eq("id", id).eq("user_id", uid);
  return done(error);
}

export async function clearDone(): Promise<Result> {
  const { supabase, uid } = await requireUser();
  const { error } = await supabase.from("todos").delete().eq("user_id", uid).not("erledigt_am", "is", null);
  return done(error);
}

// ---------- Einkauf: dieselbe Liste wie unter Ernährung ----------

export async function addShopping(input: string): Promise<Result> {
  const { supabase, uid } = await requireUser();
  const items = parseShopping(text(input, 2000) ?? "").slice(0, 60);
  if (!items.length) return { error: "Bitte gib etwas ein." };
  const { error } = await supabase
    .from("shopping_list_items")
    .insert(items.map((i) => ({ user_id: uid, name: i.name.slice(0, 120), amount: i.amount })));
  return done(error);
}

export async function checkShopping(id: string, checked: boolean): Promise<Result> {
  const { supabase, uid } = await requireUser();
  const { error } = await supabase
    .from("shopping_list_items")
    .update({ checked: checked === true })
    .eq("id", id)
    .eq("user_id", uid);
  return done(error);
}

export async function clearShopping(): Promise<Result> {
  const { supabase, uid } = await requireUser();
  const { error } = await supabase.from("shopping_list_items").delete().eq("user_id", uid).eq("checked", true);
  return done(error);
}
