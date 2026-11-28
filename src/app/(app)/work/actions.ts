"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";

type Result = { ok: true } | { error: string };

async function requireUser() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) throw new Error("Nicht angemeldet");
  return { supabase, user };
}

const clean = (s: string | null | undefined, max: number) => (s && s.trim() ? s.trim().slice(0, max) : null);

/** Merkt einen Abschnitt bzw. nimmt ihn wieder von der Merkliste. */
export async function setBookmark(
  blockId: string,
  marked: boolean,
  info: { titel: string; ort: string }
): Promise<Result> {
  const { supabase, user } = await requireUser();
  if (!/^[a-z0-9-]{1,140}$/.test(blockId)) return { error: "Unbekannter Abschnitt." };
  const { error } = marked
    ? await supabase.from("work_bookmarks").upsert(
        {
          user_id: user.id,
          block_id: blockId,
          titel: clean(info.titel, 200) ?? "Abschnitt",
          ort: clean(info.ort, 300),
          updated_at: new Date().toISOString(),
        },
        { onConflict: "user_id,block_id", ignoreDuplicates: false }
      )
    : await supabase.from("work_bookmarks").delete().eq("user_id", user.id).eq("block_id", blockId);
  if (error) return { error: "Speichern hat nicht geklappt: " + error.message };
  revalidatePath("/work");
  revalidatePath("/hub");
  return { ok: true };
}

/** Eigene Notiz an einem gemerkten Abschnitt (merkt ihn dabei automatisch). */
export async function saveBookmarkNote(
  blockId: string,
  notiz: string,
  info: { titel: string; ort: string }
): Promise<Result> {
  const { supabase, user } = await requireUser();
  if (!/^[a-z0-9-]{1,140}$/.test(blockId)) return { error: "Unbekannter Abschnitt." };
  const { error } = await supabase.from("work_bookmarks").upsert(
    {
      user_id: user.id,
      block_id: blockId,
      titel: clean(info.titel, 200) ?? "Abschnitt",
      ort: clean(info.ort, 300),
      notiz: clean(notiz, 2000),
      updated_at: new Date().toISOString(),
    },
    { onConflict: "user_id,block_id" }
  );
  if (error) return { error: "Speichern hat nicht geklappt: " + error.message };
  revalidatePath("/work");
  return { ok: true };
}
