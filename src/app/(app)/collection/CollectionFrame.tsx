"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { COLLECTION_BUCKET } from "@/lib/collection/page";
import { PLAN_STORE_MESSAGE } from "@/lib/finance/plan";
import { createClient } from "@/lib/supabase/client";

const small =
  "rounded-lg border border-[var(--hairline)] bg-[var(--surface)] px-3 py-2 text-[12px] font-semibold text-[var(--text-dim)]";

const standFmt = new Intl.DateTimeFormat("de-DE", { dateStyle: "short", timeStyle: "short", timeZone: "Europe/Berlin" });

const DAY = 86400;
type Files = Record<string, string>;

/**
 * Signierte Adressen für alle Dateien der Sammlung. Sie gelten 7 Tage und werden
 * auf dem Gerät gemerkt: Bei gleicher Adresse kommen die Bilder aus dem
 * Browser-Cache, statt bei jedem Öffnen neu geladen zu werden.
 */
async function signFiles(userId: string, version: string): Promise<Files> {
  const key = `fitai-collection-files-${userId}`;
  try {
    const cached = JSON.parse(localStorage.getItem(key) ?? "null");
    if (cached?.version === version && cached.until > Date.now()) return cached.files;
  } catch {
    // unlesbarer Eintrag: neu signieren
  }
  const bucket = createClient().storage.from(COLLECTION_BUCKET);
  const [root, img] = await Promise.all([
    bucket.list(userId, { limit: 1000 }),
    bucket.list(`${userId}/img`, { limit: 1000 }),
  ]);
  if (root.error) throw root.error;
  if (img.error) throw img.error;
  // Ordner haben keine id
  const paths = [...root.data.filter((f) => f.id).map((f) => f.name), ...img.data.filter((f) => f.id).map((f) => `img/${f.name}`)];
  if (!paths.length) return {};
  const { data, error } = await bucket.createSignedUrls(paths.map((p) => `${userId}/${p}`), 7 * DAY);
  if (error) throw error;
  const files: Files = {};
  data.forEach((d, i) => {
    if (d.signedUrl) files[paths[i]] = d.signedUrl;
  });
  try {
    localStorage.setItem(key, JSON.stringify({ version, until: Date.now() + 6 * DAY * 1000, files }));
  } catch {
    // ohne Speicher wird beim nächsten Öffnen neu signiert
  }
  return files;
}

export default function CollectionFrame({
  userId,
  version,
  store,
}: {
  userId: string;
  version: string;
  store: Record<string, unknown>;
}) {
  const router = useRouter();
  const frameRef = useRef<HTMLIFrameElement>(null);
  const storeRef = useRef(store);
  const [full, setFull] = useState(false);
  const [frame, setFrame] = useState<{ version: string; name: string } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [unsaved, setUnsaved] = useState(false);

  useEffect(() => {
    let alive = true;
    signFiles(userId, version).then(
      (files) => {
        if (!alive) return;
        setError(null);
        setFrame({ version, name: JSON.stringify({ store: storeRef.current, files }) });
      },
      (e) => alive && setError(e instanceof Error ? e.message : "Bilder nicht erreichbar.")
    );
    return () => {
      alive = false;
    };
  }, [userId, version]);

  // Häkchen („hab ich“) liegen in der Datenbank und gelten auf allen Geräten.
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const save = async () => {
      timer = undefined;
      const { error } = await createClient().from("collection_page").update({ store: storeRef.current }).eq("user_id", userId);
      setUnsaved(!!error);
    };
    const flush = () => {
      if (timer === undefined) return;
      clearTimeout(timer);
      save();
    };
    const onMessage = (e: MessageEvent) => {
      if (!frameRef.current || e.source !== frameRef.current.contentWindow) return;
      if (e.data?.type !== PLAN_STORE_MESSAGE || typeof e.data.data !== "string") return;
      try {
        storeRef.current = JSON.parse(e.data.data);
      } catch {
        return;
      }
      clearTimeout(timer);
      timer = setTimeout(save, 500);
    };
    // Zurück aus Claude: nachsehen, ob es eine neue Fassung gibt.
    const onVisible = () => {
      if (document.visibilityState === "visible") router.refresh();
      else flush();
    };
    window.addEventListener("message", onMessage);
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      window.removeEventListener("message", onMessage);
      document.removeEventListener("visibilitychange", onVisible);
      flush();
    };
  }, [userId, router]);

  return (
    <div className={full ? "fixed inset-0 z-50 flex flex-col bg-[var(--bg)]" : "-mx-4 flex h-[calc(100dvh-6rem)] flex-col"}>
      <div className="flex flex-wrap items-center gap-2 px-4 pb-2 pt-1">
        <div className="mr-auto">
          <h1 className="text-xl font-extrabold uppercase leading-none tracking-tight">Sammlung</h1>
          <p className="mt-1 font-mono text-[10px] text-[var(--text-faint)]">Stand {standFmt.format(new Date(version))}</p>
        </div>
        <button type="button" onClick={() => setFull(!full)} className={small}>
          {full ? "Schließen" : "Vollbild"}
        </button>
        {(error || unsaved) && (
          <p role="alert" className="w-full text-[13px] text-[#E0603A]">
            {error ? `Laden hat nicht geklappt: ${error}` : "Häkchen nicht gespeichert. Prüfe deine Verbindung und tippe noch mal."}
          </p>
        )}
      </div>
      {frame && (
        <iframe
          key={frame.version}
          ref={frameRef}
          name={frame.name}
          src={`/collection/view?v=${encodeURIComponent(frame.version)}`}
          title="Kartensammlung"
          sandbox="allow-scripts allow-forms allow-popups allow-popups-to-escape-sandbox"
          className="min-h-0 w-full flex-1 border-0 bg-white"
        />
      )}
    </div>
  );
}
