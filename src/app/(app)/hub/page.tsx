import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { loadCollection } from "@/lib/collection/page";
import { loadPlanVersion } from "@/lib/finance/plan";
import { todayKey } from "@/lib/todo/dates";

// Dashboard: alle Bereiche gruppiert (Körper / Kopf & Arbeit / Leben), jede
// Kachel mit einer echten Zahl statt nur einem Zähler. Passt ohne Scrollen
// auf ein Handy; ein neuer Bereich ist eine weitere <Tile> in einer Gruppe.

const dayFmt = new Intl.DateTimeFormat("de-DE", { weekday: "long", day: "numeric", month: "long" });
const planFmt = new Intl.DateTimeFormat("de-DE", { day: "2-digit", month: "2-digit", year: "2-digit", timeZone: "Europe/Berlin" });
const hoursFmt = new Intl.NumberFormat("de-DE", { maximumFractionDigits: 1 });

function daysAgo(iso: string) {
  const d = Math.floor((Date.now() - new Date(iso).getTime()) / 86400000);
  return d <= 0 ? "heute" : d === 1 ? "gestern" : `vor ${d} Tagen`;
}

export default async function HubPage() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  const uid = user!.id;
  const today = todayKey();
  const count = (table: string) => supabase.from(table).select("*", { count: "exact", head: true }).eq("user_id", uid);

  const [exercises, nutrition, sleep, booksDone, booksOpen, world, analysis, marks, plan, collection, bikes, bikeTasks, bikeDue, todos, toBuy, docs] = await Promise.all([
    count("exercises"),
    count("nutrition_entries"),
    supabase.from("sleep_log").select("date, hours").eq("user_id", uid).order("date", { ascending: false }).limit(7),
    count("books").eq("status", "done"),
    count("books").eq("status", "open"),
    count("world_countries").eq("status", "visited"),
    supabase.from("overall_analysis").select("created_at").eq("user_id", uid).maybeSingle(),
    // Kein head-Count: der verschluckt den Fehler, wenn die Tabelle (Migration 0012) noch fehlt
    supabase.from("work_bookmarks").select("block_id").eq("user_id", uid),
    loadPlanVersion(supabase, uid),
    loadCollection(supabase, uid),
    count("bikes").neq("status", "verkauft"),
    count("bike_tasks").is("erledigt_am", null),
    count("bike_tasks").is("erledigt_am", null).lte("faellig", today),
    supabase
      .from("todos")
      .select("titel, uhrzeit")
      .eq("user_id", uid)
      .is("erledigt_am", null)
      .lte("faellig", today)
      .order("faellig")
      .order("uhrzeit", { nullsFirst: false }),
    count("shopping_list_items").eq("checked", false),
    count("documents").eq("alt", false),
  ]);

  const nights = sleep.data ?? [];
  const avgSleep = nights.length ? nights.reduce((s, n) => s + Number(n.hours), 0) / nights.length : null;

  const due = (todos.data?.length ?? 0) + (bikeDue.count ?? 0);
  const next = todos.data?.[0];
  const todoStat = [
    next && `${next.uhrzeit ? `${next.uhrzeit.slice(0, 5)} ` : ""}${next.titel}`,
    toBuy.count ? `${toBuy.count} einkaufen` : null,
  ].filter(Boolean);

  return (
    <div className="flex flex-col gap-3 pt-3">
      <header>
        <div className="font-mono text-[10px] uppercase tracking-[0.18em] text-[var(--text-faint)]">
          {dayFmt.format(new Date())}
        </div>
        <h1 className="text-[28px] font-black leading-tight tracking-tight">Was steht an?</h1>
      </header>

      <div className="flex items-stretch gap-2">
        <Link
          href="/todo"
          className="flex min-w-0 flex-1 items-center gap-3 rounded-2xl border border-[var(--copper-dim)] bg-[var(--surface)] p-3 transition-transform active:scale-[0.99]"
        >
          <Chip icon="✅" chip="from-[var(--copper-dim)] to-[var(--copper)]" />
          <span className="min-w-0 flex-1">
            <span className="block text-[15px] font-bold leading-tight">To-do{due > 0 && ` · ${due} heute`}</span>
            <span className="block truncate text-[12px] text-[var(--text-faint)]">
              {todos.error ? "einrichten" : todoStat.length ? todoStat.join(" · ") : due ? "Bikes" : "Heute ist nichts fällig"}
            </span>
          </span>
          <span className="text-[var(--text-faint)]">›</span>
        </Link>
        <Link
          href="/todo?neu=1"
          aria-label="Neues To-do"
          className="flex w-14 shrink-0 items-center justify-center rounded-2xl bg-[var(--copper)] text-2xl font-bold text-[#1A1209] transition-transform active:scale-[0.97]"
        >
          +
        </Link>
      </div>

      <Group label="Körper">
        <div className="grid grid-cols-3 gap-2">
          <Tile href="/training" icon="🏋️" chip="from-[var(--copper-dim)] to-[var(--copper)]" title="Training" stat={`${exercises.count ?? 0} Übungen`} />
          <Tile href="/nutrition" icon="🍽" chip="from-[#2F5C42] to-[#3F7A56]" title="Ernährung" stat={`${nutrition.count ?? 0} Tage`} />
          <Tile
            href="/sleep"
            icon="🌙"
            chip="from-[#2E2A4A] to-[#403A66]"
            title="Schlaf"
            stat={avgSleep !== null ? `Ø ${hoursFmt.format(avgSleep)} h` : "noch leer"}
          />
        </div>
      </Group>

      <Group label="Kopf & Arbeit">
        <div className="grid grid-cols-2 gap-2">
          <Tile
            href="/work"
            icon="🧰"
            chip="from-[#17695A] to-[#2B8C77]"
            title="Berufshelfer"
            stat={marks.error ? "einrichten" : marks.data?.length ? `${marks.data.length} gemerkt` : "nachschlagen"}
            wide
          />
          <Tile
            href="/reading"
            icon="📚"
            chip="from-[#1F3550] to-[#2A4A6E]"
            title="Bücher"
            stat={`${booksDone.count ?? 0} gelesen${booksOpen.count ? ` · ${booksOpen.count} offen` : ""}`}
            wide
          />
        </div>
      </Group>

      <Group label="Leben">
        <div className="grid grid-cols-2 gap-2">
          <Tile
            href="/finance"
            icon="💶"
            chip="from-[#6B5A1E] to-[#9C8530]"
            title="Finanzen"
            stat={plan.ok && plan.version ? `Stand ${planFmt.format(new Date(plan.version))}` : "einrichten"}
            wide
          />
          <Tile href="/world" icon="🌍" chip="from-[#16404A] to-[#1F5C66]" title="Meine Welt" stat={`${world.count ?? 0} Länder`} wide />
          <Tile
            href="/collection"
            icon="🃏"
            chip="from-[#5A2A3C] to-[#8A4059]"
            title="Sammlung"
            stat={
              collection.ok && collection.version
                ? collection.karten
                  ? `${collection.karten} Karten`
                  : `Stand ${planFmt.format(new Date(collection.version))}`
                : "einrichten"
            }
            wide
          />
          <Tile
            href="/bikes"
            icon="🏍️"
            chip="from-[#33404D] to-[#526677]"
            title="Bikes"
            stat={bikeTasks.count ? `${bikeTasks.count} offen` : `${bikes.count ?? 0} Bikes`}
            wide
          />
          <div className="col-span-2">
            <Tile
              href="/documents"
              icon="🗂️"
              chip="from-[#2F4A3A] to-[#4B7058]"
              title="Meine Dokumente"
              stat={docs.count ? `${docs.count} ${docs.count === 1 ? "Dokument" : "Dokumente"}` : "ablegen"}
              wide
            />
          </div>
        </div>
      </Group>

      <Link
        href="/analysis"
        className="mt-1 flex items-center gap-3 rounded-2xl border border-dashed border-[var(--hairline)] px-3.5 py-3 transition-transform active:scale-[0.99]"
      >
        <span className="text-xl leading-none">📊</span>
        <span className="min-w-0 flex-1">
          <span className="block text-[14px] font-bold">Gesamtanalyse</span>
          <span className="block font-mono text-[10px] uppercase tracking-[0.06em] text-[var(--text-faint)]">
            {analysis.data?.created_at ? `zuletzt ${daysAgo(analysis.data.created_at)}` : "KI-Blick auf alles"}
          </span>
        </span>
        <span className="text-[var(--text-faint)]">›</span>
      </Link>
    </div>
  );
}

function Group({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <section>
      <h2 className="mb-1.5 font-mono text-[10px] uppercase tracking-[0.16em] text-[var(--text-faint)]">{label}</h2>
      {children}
    </section>
  );
}

function Chip({ icon, chip }: { icon: string; chip: string }) {
  return (
    <span className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br ${chip} text-[18px]`}>
      {icon}
    </span>
  );
}

function Tile({
  href,
  icon,
  chip,
  title,
  stat,
  wide,
}: {
  href: string;
  icon: string;
  chip: string;
  title: string;
  stat: string;
  /** Zweispaltig: Symbol links, Text rechts. Sonst gestapelt (für 3 Spalten). */
  wide?: boolean;
}) {
  return (
    <Link
      href={href}
      className={`flex rounded-2xl border border-[var(--hairline)] bg-[var(--surface)] p-3 transition-transform active:scale-[0.98] ${
        wide ? "items-center gap-3" : "flex-col gap-2.5"
      }`}
    >
      <Chip icon={icon} chip={chip} />
      <span className="min-w-0">
        <span className="block truncate text-[15px] font-bold leading-tight">{title}</span>
        <span className="block truncate font-mono text-[10px] uppercase tracking-[0.06em] text-[var(--text-faint)]">{stat}</span>
      </span>
    </Link>
  );
}
