import type { SupabaseClient } from "@supabase/supabase-js";
import { rowToPosten, rowToVerlauf, rowToWiederkehrend, type FinanceData } from "./calc";

export type FinanceLoad =
  | { ok: true; data: FinanceData }
  | { ok: false; setupMissing: boolean; message: string };

const isMissingTable = (e: { code?: string; message?: string }) =>
  e.code === "42P01" || e.code === "PGRST205" || /does not exist|schema cache/i.test(e.message ?? "");

/** Lädt alle Finanzdaten des Benutzers (RLS beschränkt ohnehin auf die eigenen Zeilen). */
export async function loadFinance(supabase: SupabaseClient, userId: string): Promise<FinanceLoad> {
  const [p, w, v] = await Promise.all([
    supabase.from("fin_posten").select("*").eq("user_id", userId).order("sort").order("created_at"),
    supabase.from("fin_wiederkehrend").select("*").eq("user_id", userId).order("created_at"),
    supabase.from("fin_verlauf").select("*").eq("user_id", userId).order("monat"),
  ]);
  const err = p.error ?? w.error ?? v.error;
  if (err) return { ok: false, setupMissing: isMissingTable(err), message: err.message };
  return {
    ok: true,
    data: {
      posten: (p.data ?? []).map(rowToPosten),
      wiederkehrend: (w.data ?? []).map(rowToWiederkehrend),
      verlauf: (v.data ?? []).map(rowToVerlauf),
    },
  };
}
