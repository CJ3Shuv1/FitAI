import { type NextRequest } from "next/server";
import { updateSession } from "@/lib/supabase/middleware";

export async function proxy(request: NextRequest) {
  return updateSession(request);
}

// Everything the browser needs to judge installability (manifest, icons,
// service worker) must be reachable WITHOUT a login cookie — otherwise the
// auth redirect answers with the /login HTML instead of the real file.
// /api/launcher prüft die Anmeldung selbst (Token statt Cookie).
export const config = {
  matcher: [
    "/((?!api/launcher|_next/static|_next/image|favicon\\.ico|manifest\\.webmanifest|sw\\.js|\\.well-known|icon|apple-icon|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)",
  ],
};
