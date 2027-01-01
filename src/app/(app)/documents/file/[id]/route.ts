import { createClient } from "@/lib/supabase/server";
import { DOC_BUCKET, docPath } from "@/lib/documents/types";

/** Öffnet ein Dokument über einen kurzlebigen Link; ?download=1 speichert es. */
export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return new Response("Nicht angemeldet", { status: 401 });
  if (!/^[0-9a-f-]{36}$/i.test(id)) return new Response("Dokument nicht gefunden.", { status: 404 });

  const { data: doc } = await supabase.from("documents").select("datei").eq("user_id", user.id).eq("id", id).maybeSingle();
  if (!doc) return new Response("Dokument nicht gefunden.", { status: 404 });

  const download = new URL(request.url).searchParams.has("download") ? doc.datei : false;
  const { data, error } = await supabase.storage
    .from(DOC_BUCKET)
    .createSignedUrl(docPath(user.id, id), 60, { download });
  if (error || !data) return new Response("Das Dokument konnte nicht geladen werden.", { status: 502 });

  return new Response(null, {
    status: 302,
    headers: { Location: data.signedUrl, "Cache-Control": "private, no-store", "Referrer-Policy": "no-referrer" },
  });
}
