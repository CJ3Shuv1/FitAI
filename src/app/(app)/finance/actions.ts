"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { RHYTHMUS, heute, monatsErster, type Rhythmus } from "@/lib/finance/calc";

type Result = { ok: true } | { error: string };

async function requireUser() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) throw new Error("Nicht angemeldet");
  return { supabase, user };
}

function done(): Result {
  revalidatePath("/finance");
  revalidatePath("/hub");
  return { ok: true };
}

const cents = (n: number) => Math.round(n * 100) / 100;
const isDate = (s: unknown): s is string => typeof s === "string" && /^\d{4}-\d{2}-\d{2}$/.test(s);
const text = (s: unknown, max = 200) => (typeof s === "string" && s.trim() ? s.trim().slice(0, max) : null);

/** Merkt den Stand von Vermögen und Schulden für den laufenden Monat (Verlauf). */
async function recordHistory(supabase: Awaited<ReturnType<typeof createClient>>, userId: string) {
  const { data } = await supabase.from("fin_posten").select("art, betrag").eq("user_id", userId);
  const sum = (art: string) =>
    (data ?? []).filter((p) => p.art === art).reduce((s, p) => s + (Number(p.betrag) || 0), 0);
  await supabase.from("fin_verlauf").upsert(
    { user_id: userId, monat: monatsErster(heute()), vermoegen: cents(sum("vermoegen")), schulden: cents(sum("schuld")) },
    { onConflict: "user_id,monat" }
  );
}

export type WiederkehrendInput = {
  id?: string;
  richtung: "einnahme" | "ausgabe";
  name: string;
  kategorie: string | null;
  betrag: number;
  rhythmus: Rhythmus;
  stichtag: number | null;
  start: string | null;
  ende: string | null;
  aktiv: boolean;
};

export async function saveWiederkehrend(input: WiederkehrendInput): Promise<Result> {
  const { supabase, user } = await requireUser();
  const name = text(input.name);
  if (!name) return { error: "Gib eine Bezeichnung ein." };
  if (!Number.isFinite(input.betrag) || input.betrag < 0) {
    return { error: "Gib den Betrag als positive Zahl ein, zum Beispiel 49,99." };
  }
  if (input.stichtag !== null && !(Number.isInteger(input.stichtag) && input.stichtag >= 1 && input.stichtag <= 31)) {
    return { error: "Der Tag im Monat muss zwischen 1 und 31 liegen." };
  }
  const start = isDate(input.start) ? input.start : null;
  const ende = isDate(input.ende) ? input.ende : null;
  if (start && ende && ende < start) return { error: "„Läuft bis“ liegt vor der ersten Fälligkeit." };

  const row = {
    user_id: user.id,
    richtung: input.richtung === "einnahme" ? "einnahme" : "ausgabe",
    name,
    kategorie: text(input.kategorie, 80),
    betrag: cents(input.betrag),
    rhythmus: RHYTHMUS[input.rhythmus] ? input.rhythmus : "monatlich",
    stichtag: input.stichtag,
    start,
    ende,
    aktiv: input.aktiv !== false,
    updated_at: new Date().toISOString(),
  };
  const { error } = input.id
    ? await supabase.from("fin_wiederkehrend").update(row).eq("id", input.id).eq("user_id", user.id)
    : await supabase.from("fin_wiederkehrend").insert(row);
  if (error) return { error: "Speichern hat nicht geklappt: " + error.message };
  return done();
}

export type PostenInput = {
  id?: string;
  art: "vermoegen" | "schuld";
  name: string;
  kategorie: string | null;
  betrag: number;
  zins: number | null;
  rate: number | null;
  notiz: string | null;
};

export async function savePosten(input: PostenInput): Promise<Result> {
  const { supabase, user } = await requireUser();
  const name = text(input.name);
  if (!name) return { error: "Gib eine Bezeichnung ein." };
  if (!Number.isFinite(input.betrag) || input.betrag < 0) {
    return { error: "Gib den Betrag als positive Zahl ein, zum Beispiel 1.250,00." };
  }
  const schuld = input.art === "schuld";
  if (input.zins !== null && !(Number.isFinite(input.zins) && input.zins >= 0 && input.zins < 100)) {
    return { error: "Gib den Zins in Prozent ein, zum Beispiel 5,9." };
  }
  if (input.rate !== null && !(Number.isFinite(input.rate) && input.rate >= 0)) {
    return { error: "Gib die Rate als positive Zahl ein." };
  }

  const row = {
    user_id: user.id,
    art: schuld ? "schuld" : "vermoegen",
    name,
    kategorie: text(input.kategorie, 80),
    betrag: cents(input.betrag),
    zins: schuld ? input.zins : null,
    rate: schuld && input.rate !== null ? cents(input.rate) : null,
    notiz: text(input.notiz, 500),
    updated_at: new Date().toISOString(),
  };
  const { error } = input.id
    ? await supabase.from("fin_posten").update(row).eq("id", input.id).eq("user_id", user.id)
    : await supabase.from("fin_posten").insert(row);
  if (error) return { error: "Speichern hat nicht geklappt: " + error.message };
  await recordHistory(supabase, user.id);
  return done();
}

export async function deleteFinanceRow(table: "fin_posten" | "fin_wiederkehrend", id: string): Promise<Result> {
  const { supabase, user } = await requireUser();
  if (table !== "fin_posten" && table !== "fin_wiederkehrend") return { error: "Unbekannte Tabelle." };
  const { error } = await supabase.from(table).delete().eq("id", id).eq("user_id", user.id);
  if (error) return { error: "Löschen hat nicht geklappt: " + error.message };
  if (table === "fin_posten") await recordHistory(supabase, user.id);
  return done();
}

/**
 * Übernimmt eine Sicherung aus dem eigenständigen Finanzplaner
 * („Sicherung speichern“ → finanzplaner-sicherung-JJJJ-MM-TT.json).
 * Ersetzt alle bisherigen Finanzdaten des Benutzers.
 */
export async function importFinanzplanerBackup(json: string): Promise<Result & { count?: number }> {
  const { supabase, user } = await requireUser();
  let parsed: unknown;
  try {
    parsed = JSON.parse(json);
  } catch {
    return { error: "Die Datei ist keine gültige Sicherung." };
  }
  const d = (parsed as { daten?: Record<string, unknown> })?.daten;
  if (!d || !Array.isArray(d.posten) || !Array.isArray(d.wiederkehrend)) {
    return { error: "Die Datei ist keine Sicherung des Finanzplaners." };
  }
  const now = new Date().toISOString();
  const posten = (d.posten as Record<string, unknown>[]).flatMap((p) => {
    const name = text(p.name);
    const betrag = Number(p.betrag);
    if (!name || !Number.isFinite(betrag)) return [];
    const schuld = p.art === "schuld";
    const zins = p.zins === null || p.zins === undefined || p.zins === "" ? null : Number(p.zins);
    const rate = p.rate === null || p.rate === undefined || p.rate === "" ? null : Number(p.rate);
    return [{
      user_id: user.id,
      art: schuld ? "schuld" : "vermoegen",
      name,
      kategorie: text(p.kategorie, 80),
      betrag: cents(Math.max(0, betrag)),
      zins: schuld && zins !== null && Number.isFinite(zins) ? zins : null,
      rate: schuld && rate !== null && Number.isFinite(rate) ? cents(rate) : null,
      notiz: text(p.notiz, 500),
      updated_at: now,
    }];
  });
  const wiederkehrend = (d.wiederkehrend as Record<string, unknown>[]).flatMap((w) => {
    const name = text(w.name);
    const betrag = Number(w.betrag);
    if (!name || !Number.isFinite(betrag) || betrag < 0) return [];
    const tag = w.stichtag === null || w.stichtag === undefined || w.stichtag === "" ? null : Number(w.stichtag);
    return [{
      user_id: user.id,
      richtung: w.richtung === "einnahme" ? "einnahme" : "ausgabe",
      name,
      kategorie: text(w.kategorie, 80),
      betrag: cents(betrag),
      rhythmus: RHYTHMUS[w.rhythmus as Rhythmus] ? w.rhythmus : "monatlich",
      stichtag: tag !== null && Number.isInteger(tag) && tag >= 1 && tag <= 31 ? tag : null,
      start: isDate(w.start) ? w.start : null,
      ende: isDate(w.ende) ? w.ende : null,
      aktiv: w.aktiv !== false,
      quelle: w.quelle === "erkannt" ? "erkannt" : "manuell",
      notiz: text(w.notiz, 500),
      updated_at: now,
    }];
  });
  const verlauf = (Array.isArray(d.verlauf) ? (d.verlauf as Record<string, unknown>[]) : []).flatMap((v) =>
    isDate(v.monat) && Number.isFinite(Number(v.vermoegen)) && Number.isFinite(Number(v.schulden))
      ? [{ user_id: user.id, monat: v.monat, vermoegen: cents(Number(v.vermoegen)), schulden: cents(Number(v.schulden)) }]
      : []
  );

  // Ersetzen statt anhängen, so wie „Sicherung laden“ im Finanzplaner.
  // Erst das Neue einfügen, dann das Alte löschen: Scheitert etwas
  // zwischendrin, ist nichts verloren (höchstens doppelt).
  const [oldP, oldW] = await Promise.all([
    supabase.from("fin_posten").select("id").eq("user_id", user.id),
    supabase.from("fin_wiederkehrend").select("id").eq("user_id", user.id),
  ]);
  if (oldP.error || oldW.error) return { error: "Import abgebrochen: " + (oldP.error ?? oldW.error)!.message };
  if (posten.length) {
    const { error } = await supabase.from("fin_posten").insert(posten);
    if (error) return { error: "Import der Posten fehlgeschlagen: " + error.message };
  }
  if (wiederkehrend.length) {
    const { error } = await supabase.from("fin_wiederkehrend").insert(wiederkehrend);
    if (error) return { error: "Import der Fixkosten fehlgeschlagen (Posten sind schon übernommen): " + error.message };
  }
  const oldPIds = (oldP.data ?? []).map((r) => r.id);
  const oldWIds = (oldW.data ?? []).map((r) => r.id);
  if (oldPIds.length) await supabase.from("fin_posten").delete().in("id", oldPIds).eq("user_id", user.id);
  if (oldWIds.length) await supabase.from("fin_wiederkehrend").delete().in("id", oldWIds).eq("user_id", user.id);
  if (verlauf.length) {
    const { error } = await supabase.from("fin_verlauf").upsert(verlauf, { onConflict: "user_id,monat" });
    if (error) return { error: "Import des Verlaufs fehlgeschlagen: " + error.message };
  }
  await recordHistory(supabase, user.id);
  revalidatePath("/finance");
  revalidatePath("/hub");
  return { ok: true, count: posten.length + wiederkehrend.length };
}
