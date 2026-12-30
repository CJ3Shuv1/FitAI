import type { SupabaseClient } from "@supabase/supabase-js";
import { nextDue, todayKey } from "./dates";

/** Wiederkehrendes rückt auf den nächsten Termin, alles andere wird abgehakt. */
export async function finishTodo(supabase: SupabaseClient, uid: string, id: string, bike: boolean): Promise<{ message: string } | null> {
  const erledigt = { erledigt_am: new Date().toISOString() };
  if (bike) return (await supabase.from("bike_tasks").update(erledigt).eq("id", id).eq("user_id", uid)).error;
  const { data: t, error } = await supabase
    .from("todos")
    .select("wiederholung, anker, faellig")
    .eq("id", id)
    .eq("user_id", uid)
    .maybeSingle();
  if (error || !t) return error ?? { message: "Aufgabe nicht gefunden." };
  const change = t.wiederholung ? { faellig: nextDue(t.wiederholung, t.anker, t.faellig, todayKey()) } : erledigt;
  return (await supabase.from("todos").update(change).eq("id", id).eq("user_id", uid)).error;
}
