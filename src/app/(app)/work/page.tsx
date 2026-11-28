import { createClient } from "@/lib/supabase/server";
import { WORK_BUCKET, workContentPath } from "@/lib/work/content";
import WorkBoard, { type Bookmark } from "./WorkBoard";
import "./work.css";

export default async function WorkPage() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  const userId = user!.id;

  const [files, marks] = await Promise.all([
    supabase.storage.from(WORK_BUCKET).list(userId, { search: "berufshelfer.json" }),
    supabase.from("work_bookmarks").select("block_id, titel, ort, notiz, updated_at").eq("user_id", userId).order("updated_at", { ascending: false }),
  ]);

  // Bucket oder Tabelle fehlen → Migration 0012 noch nicht ausgeführt
  const setupMissing = !!marks.error || !!files.error;
  const file = files.data?.find((f) => f.name === "berufshelfer.json") ?? null;

  let source: { url: string; version: string } | null = null;
  if (file) {
    const { data } = await supabase.storage.from(WORK_BUCKET).createSignedUrl(workContentPath(userId), 60 * 60);
    if (data?.signedUrl) source = { url: data.signedUrl, version: file.updated_at ?? file.id ?? "1" };
  }

  const bookmarks: Bookmark[] = (marks.data ?? []).map((m) => ({
    blockId: m.block_id,
    titel: m.titel,
    ort: m.ort,
    notiz: m.notiz,
  }));

  return <WorkBoard userId={userId} source={source} bookmarks={bookmarks} setupMissing={setupMissing} />;
}
