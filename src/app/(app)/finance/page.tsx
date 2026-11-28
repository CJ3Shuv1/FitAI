import { createClient } from "@/lib/supabase/server";
import { loadFinance } from "@/lib/finance/storage";
import FinanceBoard from "./FinanceBoard";

export default async function FinancePage() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  const result = await loadFinance(supabase, user!.id);

  if (!result.ok) {
    return (
      <div className="pt-2">
        <h1 className="text-3xl font-extrabold uppercase tracking-tight">Finanzen</h1>
        <div className="mt-4 rounded-2xl border border-[var(--copper-dim)] bg-[rgba(217,123,63,0.08)] p-4 text-[13px] text-[var(--text-dim)]">
          {result.setupMissing ? (
            <>
              <b className="text-[var(--text)]">Datenbank noch nicht eingerichtet.</b> Führe einmal die
              Migration <code className="font-mono">supabase/migrations/0012_finance_work.sql</code> im
              Supabase SQL Editor aus und lade die Seite neu. Die Tabellen sind so eingestellt, dass nur
              du deine eigenen Zahlen sehen kannst.
            </>
          ) : (
            <>
              <b className="text-[var(--text)]">Laden hat nicht geklappt.</b> {result.message}
            </>
          )}
        </div>
      </div>
    );
  }

  return <FinanceBoard data={result.data} />;
}
