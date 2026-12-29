import { createClient } from "@/lib/supabase/server";
import { loadPlanVersion } from "@/lib/finance/plan";
import PlanFrame from "./PlanFrame";
import PlanUpload from "./PlanUpload";

export default async function FinancePage() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  const userId = user!.id;
  const plan = await loadPlanVersion(supabase, userId);

  if (plan.ok && plan.version) return <PlanFrame userId={userId} version={plan.version} />;

  return (
    <div className="pt-2">
      <h1 className="text-3xl font-extrabold uppercase tracking-tight">Finanzen</h1>
      {!plan.ok ? (
        <div className="mt-4 rounded-2xl border border-[var(--copper-dim)] bg-[rgba(217,123,63,0.08)] p-4 text-[13px] text-[var(--text-dim)]">
          {plan.setupMissing ? (
            <>
              <b className="text-[var(--text)]">Datenbank noch nicht eingerichtet.</b> Führe einmal die Migration{" "}
              <code className="font-mono">supabase/migrations/0013_finance_plan.sql</code> im Supabase SQL Editor aus und
              lade die Seite neu.
            </>
          ) : (
            <>
              <b className="text-[var(--text)]">Laden hat nicht geklappt.</b> {plan.message}
            </>
          )}
        </div>
      ) : (
        <div className="mt-4 rounded-2xl border border-dashed border-[var(--hairline)] p-5 text-center">
          <div className="mb-1 text-base font-bold">Noch kein Finanzplan hinterlegt</div>
          <p className="mb-4 text-[13px] text-[var(--text-faint)]">
            Lade einmal die HTML-Datei deines Finanzplans aus Claude hoch. Sie liegt nur in deinem Konto.
          </p>
          <PlanUpload
            userId={userId}
            label="HTML hochladen"
            className="rounded-xl bg-[var(--copper)] px-5 py-2.5 text-sm font-bold text-[#1A1209]"
          />
        </div>
      )}
    </div>
  );
}
