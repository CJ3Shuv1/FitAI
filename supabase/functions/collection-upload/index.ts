// Nimmt Dateien der Kartensammlung von Claude an und legt sie privat ab.
//
//   PUT /functions/v1/collection-upload?path=img/k0.webp
//   x-upload-token: <Schlüssel>, dessen SHA-256 in collection_upload_tokens steht
//
// Der Schlüssel gilt höchstens eine Stunde und nur für den Ordner seines
// Benutzers. index.html zuletzt schicken: Sie landet in collection_page und
// löst in der App die neue Fassung aus (?karten=… = Stückzahl für den Hub).
import { createClient } from "npm:@supabase/supabase-js@2";

const MAX = 10 * 1024 * 1024;
const TYPES: Record<string, string> = {
  html: "text/html; charset=utf-8",
  json: "application/json",
  webp: "image/webp",
  png: "image/png",
  jpg: "image/jpeg",
};
const PATH = /^(?:index\.html|[a-z0-9_-]{1,60}\.json|img\/[a-z0-9_-]{1,60}\.(?:webp|png|jpg))$/;

const reply = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

Deno.serve(async (req) => {
  if (req.method !== "PUT") return reply(405, { error: "Nur PUT" });
  const token = req.headers.get("x-upload-token") ?? "";
  if (token.length < 32) return reply(401, { error: "Schlüssel fehlt" });

  const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, {
    auth: { persistSession: false },
  });
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(token));
  const hash = Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("");
  const { data: grant } = await db
    .from("collection_upload_tokens")
    .select("user_id")
    .eq("token_hash", hash)
    .gt("expires_at", new Date().toISOString())
    .maybeSingle();
  if (!grant) return reply(401, { error: "Schlüssel ungültig oder abgelaufen" });

  const url = new URL(req.url);
  const path = url.searchParams.get("path") ?? "";
  if (!PATH.test(path)) return reply(400, { error: "Pfad nicht erlaubt" });
  if (Number(req.headers.get("content-length") ?? 0) > MAX) return reply(413, { error: "Datei zu groß" });
  const body = new Uint8Array(await req.arrayBuffer());
  if (!body.length || body.length > MAX) return reply(413, { error: "Datei leer oder zu groß" });

  if (path === "index.html") {
    const karten = Number(url.searchParams.get("karten"));
    const row: Record<string, unknown> = { user_id: grant.user_id, html: new TextDecoder().decode(body) };
    if (Number.isInteger(karten) && karten > 0) row.karten = karten;
    const { error } = await db.from("collection_page").upsert(row, { onConflict: "user_id" });
    return error ? reply(500, { error: error.message }) : reply(200, { ok: true, path });
  }

  const { error } = await db.storage.from("collection").upload(`${grant.user_id}/${path}`, body, {
    contentType: TYPES[path.split(".").pop()!],
    cacheControl: "31536000", // jede Fassung bekommt neue signierte Adressen
    upsert: true,
  });
  return error ? reply(500, { error: error.message }) : reply(200, { ok: true, path, bytes: body.length });
});
