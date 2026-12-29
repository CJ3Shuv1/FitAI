import { createClient } from "@/lib/supabase/server";
import { FILE_BRIDGE } from "@/lib/collection/page";
import { withBridge } from "@/lib/finance/plan";

// „sandbox“ gilt auch beim direkten Aufruf: Die Seite bekommt nie den Ursprung
// der App. Netzwerkzugriffe gehen nur zu Google Fonts und zum eigenen Speicher.
// Die Suche braucht Formulare; abschicken lassen sie sich nicht (form-action).
const FILES = new URL(process.env.NEXT_PUBLIC_SUPABASE_URL!).origin;
const CSP = [
  "sandbox allow-scripts allow-forms allow-popups allow-popups-to-escape-sandbox",
  "default-src 'none'",
  "script-src 'unsafe-inline'",
  "style-src 'unsafe-inline' https://fonts.googleapis.com",
  "font-src data: https://fonts.gstatic.com",
  `img-src data: blob: ${FILES}`,
  `connect-src ${FILES}`,
  "form-action 'none'",
  "base-uri 'none'",
  "frame-ancestors 'self'",
].join("; ");

export async function GET() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return new Response("Nicht angemeldet", { status: 401 });

  const { data, error } = await supabase.from("collection_page").select("html").eq("user_id", user.id).maybeSingle();
  if (error || !data) return new Response("Die Sammlung konnte nicht geladen werden.", { status: 404 });

  return new Response(withBridge(data.html, FILE_BRIDGE), {
    headers: {
      "Content-Type": "text/html; charset=utf-8",
      "Content-Security-Policy": CSP,
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
      "Referrer-Policy": "no-referrer",
    },
  });
}
