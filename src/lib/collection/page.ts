import type { SupabaseClient } from "@supabase/supabase-js";

// Die Kartensammlung ist wie der Finanzplan eine fertige HTML-Seite aus Claude.
// Die Seite liegt in collection_page, ihre Daten und Bilder (rund 250 MB) privat
// im Bucket "collection" (Migration 0014). Claude lädt neue Fassungen über die
// Edge Function "collection-upload" hoch.

export const COLLECTION_BUCKET = "collection";

export type CollectionLoad =
  | { ok: true; version: string | null; karten: number | null; store: Record<string, unknown> }
  | { ok: false; setupMissing: boolean; message: string };

export async function loadCollection(supabase: SupabaseClient, userId: string): Promise<CollectionLoad> {
  const { data, error } = await supabase
    .from("collection_page")
    .select("updated_at, karten, store")
    .eq("user_id", userId)
    .maybeSingle();
  if (error) {
    const setupMissing =
      error.code === "42P01" || error.code === "PGRST205" || /does not exist|schema cache/i.test(error.message);
    return { ok: false, setupMissing, message: error.message };
  }
  return { ok: true, version: data?.updated_at ?? null, karten: data?.karten ?? null, store: data?.store ?? {} };
}

// Läuft vor dem Speicher-Skript aus withBridge. window.name bringt { store, files }
// mit; files ordnet jeder Datei ihre signierte Adresse zu. fetch("karten.json")
// und url(img/k0.webp) in der Seite landen dadurch im privaten Bucket, ohne dass
// die Seite selbst angepasst werden muss.
export const FILE_BRIDGE = `<script>(()=>{
let o={};try{o=JSON.parse(window.name)||{}}catch{}
const F=o.files||{};window.name=JSON.stringify(o.store||{});
const at=u=>{const k=String(u).replace(/^\\.\\//,"").split(/[?#]/)[0];return Object.hasOwn(F,k)?F[k]:null};
const load=window.fetch.bind(window);
window.fetch=(u,i)=>load(typeof u==="string"&&at(u)||u,i);
const fix=e=>{
const s=e.getAttribute("style");
if(s&&s.includes("url(")){const n=s.replace(/url\\((["']?)([^"')]+)\\1\\)/g,(m,q,u)=>at(u)?"url("+at(u)+")":m);if(n!==s)e.setAttribute("style",n)}
if(e.localName==="img"){const u=at(e.getAttribute("src")||"");if(u)e.src=u}};
new MutationObserver(l=>{for(const m of l)if(m.type==="attributes")fix(m.target);else for(const n of m.addedNodes)if(n.nodeType===1){fix(n);n.querySelectorAll("[style],img").forEach(fix)}}).observe(document,{childList:true,subtree:true,attributes:true,attributeFilter:["style","src"]});
})()</script>`;
