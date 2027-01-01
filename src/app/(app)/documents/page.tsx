import { createClient } from "@/lib/supabase/server";
import type { Doc } from "@/lib/documents/types";
import DocumentBoard from "./DocumentBoard";

export default async function DocumentsPage() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  const { data, error } = await supabase
    .from("documents")
    .select("id, name, kategorie, datei, mime, bytes, alt, created_at")
    .eq("user_id", user!.id)
    .order("created_at", { ascending: false });

  if (error) {
    return (
      <div className="pt-2">
        <h1 className="text-3xl font-extrabold uppercase tracking-tight">Meine Dokumente</h1>
        <div className="mt-4 rounded-2xl border border-[var(--copper-dim)] bg-[rgba(217,123,63,0.08)] p-4 text-[13px] text-[var(--text-dim)]">
          {error.code === "42P01" || error.code === "42703" || error.code === "PGRST205" ? (
            <>
              <b className="text-[var(--text)]">Datenbank noch nicht eingerichtet.</b> Führe einmal die Migrationen{" "}
              <code className="font-mono">0016_documents.sql</code> und{" "}
              <code className="font-mono">0017_documents_alt.sql</code> aus <code className="font-mono">supabase/migrations</code>{" "}
              im Supabase SQL Editor aus und lade die Seite neu.
            </>
          ) : (
            <>
              <b className="text-[var(--text)]">Laden hat nicht geklappt.</b> {error.message}
            </>
          )}
        </div>
      </div>
    );
  }

  return <DocumentBoard userId={user!.id} docs={(data ?? []) as Doc[]} />;
}
