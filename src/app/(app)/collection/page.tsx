import { createClient } from "@/lib/supabase/server";
import { loadCollection } from "@/lib/collection/page";
import CollectionFrame from "./CollectionFrame";

export default async function CollectionPage() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  const userId = user!.id;
  const page = await loadCollection(supabase, userId);

  if (page.ok && page.version) return <CollectionFrame userId={userId} version={page.version} store={page.store} />;

  return (
    <div className="pt-2">
      <h1 className="text-3xl font-extrabold uppercase tracking-tight">Sammlung</h1>
      {page.ok ? (
        <div className="mt-4 rounded-2xl border border-dashed border-[var(--hairline)] p-5 text-center">
          <div className="mb-1 text-base font-bold">Noch keine Sammlung hinterlegt</div>
          <p className="text-[13px] text-[var(--text-faint)]">
            Sag Claude, dass deine Kartensammlung in FitAI geladen werden soll. Sie liegt nur in deinem Konto.
          </p>
        </div>
      ) : (
        <div className="mt-4 rounded-2xl border border-[var(--copper-dim)] bg-[rgba(217,123,63,0.08)] p-4 text-[13px] text-[var(--text-dim)]">
          {page.setupMissing ? (
            <>
              <b className="text-[var(--text)]">Datenbank noch nicht eingerichtet.</b> Führe einmal die Migration{" "}
              <code className="font-mono">supabase/migrations/0014_collection_bikes.sql</code> im Supabase SQL Editor aus
              und lade die Seite neu.
            </>
          ) : (
            <>
              <b className="text-[var(--text)]">Laden hat nicht geklappt.</b> {page.message}
            </>
          )}
        </div>
      )}
    </div>
  );
}
