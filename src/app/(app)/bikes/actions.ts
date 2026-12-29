"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { BIKE_STATUS, type BikeInput } from "@/lib/bikes/types";

type Result = { ok: true } | { error: string };

async function requireUser() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) throw new Error("Nicht angemeldet");
  return { supabase, user };
}

function done(error: { message: string } | null): Result {
  if (error) return { error: "Speichern fehlgeschlagen: " + error.message };
  revalidatePath("/bikes");
  revalidatePath("/hub");
  return { ok: true };
}

const text = (v: unknown, max: number) => (typeof v === "string" && v.trim() ? v.trim().slice(0, max) : null);
const date = (v: unknown) => (typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : null);
const int = (v: unknown, min: number, max: number) =>
  typeof v === "number" && Number.isInteger(v) && v >= min && v <= max ? v : null;

export async function saveBike(id: string | null, input: BikeInput): Promise<Result> {
  const { supabase, user } = await requireUser();
  const name = text(input.name, 80);
  if (!name) return { error: "Bitte gib einen Namen ein." };
  const row = {
    name,
    modell: text(input.modell, 80),
    baujahr: int(input.baujahr, 1900, 2100),
    km: int(input.km, 0, 2_000_000),
    status: Object.hasOwn(BIKE_STATUS, input.status) ? input.status : "behalten",
    hu_bis: date(input.hu_bis),
    notiz: text(input.notiz, 1000),
    updated_at: new Date().toISOString(),
  };
  const { error } = id
    ? await supabase.from("bikes").update(row).eq("id", id).eq("user_id", user.id)
    : await supabase.from("bikes").insert({ ...row, user_id: user.id, sort: 100 });
  return done(error);
}

export async function deleteBike(id: string): Promise<Result> {
  const { supabase, user } = await requireUser();
  const { error } = await supabase.from("bikes").delete().eq("id", id).eq("user_id", user.id);
  return done(error);
}

export async function addBikeTask(bikeId: string, titel: string, faellig: string | null): Promise<Result> {
  const { supabase, user } = await requireUser();
  const t = text(titel, 200);
  if (!t) return { error: "Bitte gib eine Aufgabe ein." };
  const { error } = await supabase
    .from("bike_tasks")
    .insert({ user_id: user.id, bike_id: bikeId, titel: t, faellig: date(faellig) });
  return done(error);
}

export async function toggleBikeTask(id: string, erledigt: boolean): Promise<Result> {
  const { supabase, user } = await requireUser();
  const { error } = await supabase
    .from("bike_tasks")
    .update({ erledigt_am: erledigt ? new Date().toISOString() : null })
    .eq("id", id)
    .eq("user_id", user.id);
  return done(error);
}

export async function deleteBikeTask(id: string): Promise<Result> {
  const { supabase, user } = await requireUser();
  const { error } = await supabase.from("bike_tasks").delete().eq("id", id).eq("user_id", user.id);
  return done(error);
}
