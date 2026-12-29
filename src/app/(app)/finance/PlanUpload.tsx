"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";

const MAX_BYTES = 5 * 1024 * 1024;

/** Knopf, der die Finanzplan-HTML privat ins eigene Konto lädt (Ersteinrichtung oder ohne Connector). */
export default function PlanUpload({ userId, label, className }: { userId: string; label: string; className: string }) {
  const router = useRouter();
  const fileRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function upload(file: File) {
    setBusy(true);
    setError(null);
    try {
      if (file.size > MAX_BYTES) throw new Error("Die Datei ist zu groß (höchstens 5 MB).");
      const html = await file.text();
      if (!/<(!doctype html|html|body)\b/i.test(html)) throw new Error("Das ist keine HTML-Seite.");
      const { error } = await createClient().from("fin_plan").upsert({ user_id: userId, html }, { onConflict: "user_id" });
      if (error) throw new Error("Hochladen fehlgeschlagen: " + error.message);
      router.refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Hochladen fehlgeschlagen.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <button type="button" disabled={busy} onClick={() => fileRef.current?.click()} className={`${className} disabled:opacity-60`}>
        {busy ? "Lade hoch…" : label}
      </button>
      <input
        ref={fileRef}
        type="file"
        accept=".html,.htm,text/html"
        aria-label="Finanzplan-HTML auswählen"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          e.target.value = "";
          if (f) upload(f);
        }}
      />
      {error && (
        <p role="alert" className="w-full text-[13px] text-[#E0603A]">
          {error}
        </p>
      )}
    </>
  );
}
