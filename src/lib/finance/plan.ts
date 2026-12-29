import type { SupabaseClient } from "@supabase/supabase-js";

// Der Finanzplan ist eine fertige HTML-Seite, die als Artefakt in Claude
// gepflegt wird. Sie enthält echte Zahlen und liegt deshalb NICHT im Repo,
// sondern privat in der Tabelle fin_plan (Migration 0013). Claude schreibt
// neue Fassungen über den Supabase-Connector dorthin.

/** Nachricht aus dem Rahmen: neuer Inhalt des Speichers der Plan-Seite. */
export const PLAN_STORE_MESSAGE = "fitai-plan-store";

export type PlanLoad = { ok: true; version: string | null } | { ok: false; setupMissing: boolean; message: string };

/** Zeitstempel des hinterlegten Plans, null wenn noch keiner da ist. */
export async function loadPlanVersion(supabase: SupabaseClient, userId: string): Promise<PlanLoad> {
  const { data, error } = await supabase.from("fin_plan").select("updated_at").eq("user_id", userId).maybeSingle();
  if (error) {
    const setupMissing =
      error.code === "42P01" || error.code === "PGRST205" || /does not exist|schema cache/i.test(error.message);
    return { ok: false, setupMissing, message: error.message };
  }
  return { ok: true, version: data?.updated_at ?? null };
}

// Der Plan läuft abgeschottet (eigener Ursprung, kein Zugriff auf Login und
// App-Daten). Damit fällt sein localStorage weg; dieses Skript ersetzt es:
// Startwerte kommen über window.name herein, Änderungen per postMessage zurück.
const BRIDGE = `<script>(()=>{
let d={};try{d=JSON.parse(window.name)||{}}catch{}
const send=()=>parent.postMessage({type:${JSON.stringify(PLAN_STORE_MESSAGE)},data:JSON.stringify(d)},"*");
const store={getItem:k=>Object.hasOwn(d,k)?d[k]:null,setItem(k,v){d[k]=String(v);send()},removeItem(k){delete d[k];send()},clear(){d={};send()},key:i=>Object.keys(d)[i]??null,get length(){return Object.keys(d).length}};
Object.defineProperty(window,"localStorage",{value:store,configurable:true});
document.addEventListener("click",e=>{const a=e.target.closest?.("a[href]");if(a&&/^https?:/i.test(a.getAttribute("href"))){a.target="_blank";a.rel="noopener noreferrer"}},true);
})()</script>`;

export function withBridge(html: string): string {
  const head = /<head[^>]*>/i.exec(html);
  if (!head) return BRIDGE + html;
  const at = head.index + head[0].length;
  return html.slice(0, at) + BRIDGE + html.slice(at);
}
