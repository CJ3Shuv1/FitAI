import { createClient } from "@/lib/supabase/server";
import { todayKey } from "@/lib/todo/dates";
import { BIKE_LIST, type Todo } from "@/lib/todo/types";
import type { ShoppingListItem } from "@/lib/types";
import TodoBoard from "./TodoBoard";

type Params = Record<string, string | string[] | undefined>;

export default async function TodoPage({ searchParams }: { searchParams: Promise<Params> }) {
  const params = await searchParams;
  const one = (k: string) => (typeof params[k] === "string" ? (params[k] as string) : "");
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  const uid = user!.id;

  const cols = "id, titel, notiz, wichtig, faellig, erledigt_am";
  const [open, closed, shopping, bikeTasks, bikes] = await Promise.all([
    supabase
      .from("todos")
      .select(`${cols}, liste, uhrzeit, wiederholung`)
      .eq("user_id", uid)
      .is("erledigt_am", null)
      .order("created_at"),
    supabase
      .from("todos")
      .select(`${cols}, liste, uhrzeit, wiederholung`)
      .eq("user_id", uid)
      .not("erledigt_am", "is", null)
      .order("erledigt_am", { ascending: false })
      .limit(50),
    supabase.from("shopping_list_items").select("*").eq("user_id", uid).order("created_at"),
    supabase.from("bike_tasks").select(`${cols}, bike_id`).eq("user_id", uid).is("erledigt_am", null).order("created_at"),
    supabase.from("bikes").select("id, name").eq("user_id", uid),
  ]);

  const error = open.error ?? closed.error ?? shopping.error;
  if (error) {
    const missing = error.code === "42P01" || error.code === "PGRST205";
    return (
      <div className="pt-2">
        <h1 className="text-3xl font-extrabold uppercase tracking-tight">To-do</h1>
        <p className="mt-4 rounded-2xl border border-[var(--copper-dim)] bg-[rgba(217,123,63,0.08)] p-4 text-[13px] text-[var(--text-dim)]">
          {missing
            ? "Datenbank noch nicht eingerichtet: Führe einmal supabase/migrations/0015_todos.sql im Supabase SQL Editor aus."
            : `Laden hat nicht geklappt: ${error.message}`}
        </p>
      </div>
    );
  }

  const own = [...(open.data ?? []), ...(closed.data ?? [])].map((t) => ({ ...t, uhrzeit: t.uhrzeit?.slice(0, 5) ?? null })) as Todo[];
  const names = new Map((bikes.data ?? []).map((b) => [b.id, b.name]));
  const fromBikes = (bikeTasks.data ?? []).map(({ bike_id, ...t }) => ({
    ...t,
    liste: BIKE_LIST,
    uhrzeit: null,
    wiederholung: null,
    bike: names.get(bike_id) ?? "Bike",
  })) as Todo[];

  // Über „Teilen“ (Android) kommen Titel, Text und Link einzeln an
  const shared = [...new Set([one("title"), one("text"), one("url")].map((s) => s.trim()).filter(Boolean))].join(" ");

  return (
    <TodoBoard
      todos={[...own, ...fromBikes]}
      shopping={shopping.data as ShoppingListItem[]}
      today={todayKey()}
      start={{ text: shared.slice(0, 500), list: one("liste"), focus: one("neu") === "1" || !!shared }}
    />
  );
}
