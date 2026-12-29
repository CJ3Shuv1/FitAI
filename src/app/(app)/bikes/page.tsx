import { createClient } from "@/lib/supabase/server";
import type { Bike, BikeTask } from "@/lib/bikes/types";
import BikeBoard from "./BikeBoard";

export default async function BikesPage() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  const uid = user!.id;

  const [bikes, tasks] = await Promise.all([
    supabase
      .from("bikes")
      .select("id, name, modell, baujahr, km, status, hu_bis, notiz")
      .eq("user_id", uid)
      .order("sort")
      .order("created_at"),
    supabase
      .from("bike_tasks")
      .select("id, bike_id, titel, notiz, wichtig, faellig, erledigt_am")
      .eq("user_id", uid)
      .order("wichtig", { ascending: false })
      .order("faellig", { ascending: true, nullsFirst: false })
      .order("created_at"),
  ]);

  const error = bikes.error ?? tasks.error;
  if (error) {
    const missing = error.code === "42P01" || error.code === "PGRST205";
    return (
      <div className="pt-2">
        <h1 className="text-3xl font-extrabold uppercase tracking-tight">Bikes</h1>
        <p className="mt-4 rounded-2xl border border-[var(--copper-dim)] bg-[rgba(217,123,63,0.08)] p-4 text-[13px] text-[var(--text-dim)]">
          {missing
            ? "Datenbank noch nicht eingerichtet: Führe einmal supabase/migrations/0014_collection_bikes.sql im Supabase SQL Editor aus."
            : `Laden hat nicht geklappt: ${error.message}`}
        </p>
      </div>
    );
  }
  return <BikeBoard bikes={bikes.data as Bike[]} tasks={tasks.data as BikeTask[]} />;
}
