"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { PLAN_STORE_MESSAGE } from "@/lib/finance/plan";
import { useRouter } from "next/navigation";
import PlanUpload from "./PlanUpload";

const small =
  "rounded-lg border border-[var(--hairline)] bg-[var(--surface)] px-3 py-2 text-[12px] font-semibold text-[var(--text-dim)]";

const standFmt = new Intl.DateTimeFormat("de-DE", { dateStyle: "short", timeStyle: "short", timeZone: "Europe/Berlin" });

const noSubscribe = () => () => {};

export default function PlanFrame({ userId, version }: { userId: string; version: string }) {
  const key = `fitai-fin-plan-${userId}`;
  const router = useRouter();
  const frameRef = useRef<HTMLIFrameElement>(null);
  const [full, setFull] = useState(false);

  // Eingaben im Plan (Häkchen, Szenario, Annahmen) bleiben auf diesem Gerät.
  // null = Server-Rendering: Der Rahmen startet erst, wenn sie gelesen sind.
  const stored = useSyncExternalStore(
    noSubscribe,
    () => {
      try {
        return localStorage.getItem(key) ?? "{}";
      } catch {
        return "{}";
      }
    },
    () => null
  );

  useEffect(() => {
    const onMessage = (e: MessageEvent) => {
      if (!frameRef.current || e.source !== frameRef.current.contentWindow) return;
      if (e.data?.type !== PLAN_STORE_MESSAGE || typeof e.data.data !== "string") return;
      try {
        localStorage.setItem(key, e.data.data);
      } catch {
        // ohne Speicher gelten die Eingaben nur bis zum Neuladen
      }
    };
    window.addEventListener("message", onMessage);
    return () => window.removeEventListener("message", onMessage);
  }, [key]);

  // Zurück aus Claude: nachsehen, ob es eine neue Fassung gibt.
  useEffect(() => {
    const onVisible = () => {
      if (document.visibilityState === "visible") router.refresh();
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => document.removeEventListener("visibilitychange", onVisible);
  }, [router]);

  return (
    <div className={full ? "fixed inset-0 z-50 flex flex-col bg-[var(--bg)]" : "-mx-4 flex h-[calc(100dvh-6rem)] flex-col"}>
      <div className="flex flex-wrap items-center gap-2 px-4 pb-2 pt-1">
        <div className="mr-auto">
          <h1 className="text-xl font-extrabold uppercase leading-none tracking-tight">Finanzen</h1>
          <p className="mt-1 font-mono text-[10px] text-[var(--text-faint)]">Stand {standFmt.format(new Date(version))}</p>
        </div>
        {!full && (
          <PlanUpload userId={userId} label="Aktualisieren" className={small} />
        )}
        <button type="button" onClick={() => setFull(!full)} className={small}>
          {full ? "Schließen" : "Vollbild"}
        </button>
      </div>
      {stored !== null && (
        <iframe
          key={version}
          ref={frameRef}
          name={stored}
          src={`/finance/plan?v=${encodeURIComponent(version)}`}
          title="Finanzplan"
          sandbox="allow-scripts allow-popups allow-popups-to-escape-sandbox"
          allow="clipboard-write"
          className="min-h-0 w-full flex-1 border-0 bg-white"
        />
      )}
    </div>
  );
}
