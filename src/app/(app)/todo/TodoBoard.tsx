"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useOptimistic, useRef, useState, useTransition } from "react";
import { REPEAT, addDays, dueLabel, type Repeat } from "@/lib/todo/dates";
import { calendarUrl } from "@/lib/todo/calendar";
import { parseShopping, parseTodo } from "@/lib/todo/parse";
import { BIKE_LIST, DEFAULT_LIST, SHOPPING_LIST, type Todo, type TodoInput } from "@/lib/todo/types";
import type { ShoppingListItem } from "@/lib/types";
import {
  addShopping,
  checkShopping,
  clearDone,
  clearShopping,
  completeTodo,
  deleteTodo,
  moveTodo,
  reopenTodo,
  saveTodo,
} from "./actions";

const field =
  "w-full min-w-0 rounded-lg border border-[var(--hairline)] bg-[var(--bg)] p-2.5 text-sm text-[var(--text)] [color-scheme:dark] outline-none focus:border-[var(--copper)]";
const ghost = "rounded-lg border border-[var(--hairline)] px-3 py-2 text-[12px] font-semibold text-[var(--text-dim)]";
const primary = "rounded-lg bg-[var(--copper)] px-4 py-2 text-sm font-bold text-[#1A1209] disabled:opacity-60";
const label = "font-mono text-[10px] uppercase tracking-[0.16em] text-[var(--text-faint)]";

const ALL = "Alle";
const DATES = "Termine";

type Result = { ok: true } | { error: string };
type Run = (action: () => Promise<Result>, after?: () => void, hide?: string) => void;
type Start = { text: string; list: string; focus: boolean };

const byDue = (a: Todo, b: Todo) =>
  (a.faellig ?? "9").localeCompare(b.faellig ?? "9") ||
  (a.uhrzeit ?? "99").localeCompare(b.uhrzeit ?? "99") ||
  Number(b.wichtig) - Number(a.wichtig);

function groups(todos: Todo[], today: string) {
  const week = addDays(today, 7);
  const g: [string, Todo[]][] = [
    ["Überfällig", todos.filter((t) => t.faellig && t.faellig < today)],
    ["Heute", todos.filter((t) => t.faellig === today)],
    ["Nächste 7 Tage", todos.filter((t) => t.faellig && t.faellig > today && t.faellig <= week)],
    ["Später", todos.filter((t) => t.faellig && t.faellig > week)],
    ["Ohne Datum", todos.filter((t) => !t.faellig)],
  ];
  return g.filter(([, l]) => l.length).map(([name, l]) => [name, l.sort(byDue)] as const);
}

export default function TodoBoard({
  todos,
  shopping,
  today,
  start,
}: {
  todos: Todo[];
  shopping: ShoppingListItem[];
  today: string;
  start: Start;
}) {
  const router = useRouter();
  const [pending, begin] = useTransition();
  const [hidden, hide] = useOptimistic<string[], string>([], (l, id) => [...l, id]);
  const [error, setError] = useState<string | null>(null);
  const [undo, setUndo] = useState<{ text: string; todo: Todo } | null>(null);

  const open = todos.filter((t) => !t.erledigt_am && !hidden.includes(t.id));
  const closed = todos.filter((t) => t.erledigt_am);
  const toBuy = shopping.filter((s) => !s.checked && !hidden.includes(s.id));
  const lists = [...new Set([DEFAULT_LIST, ...open.filter((t) => !t.bike).map((t) => t.liste).sort()])];
  const tabs: [string, number][] = [
    [ALL, open.length],
    [DATES, open.filter((t) => t.uhrzeit).length],
    [SHOPPING_LIST, toBuy.length],
    ...lists.map((l): [string, number] => [l, open.filter((t) => t.liste === l).length]),
  ];
  const bikes = open.filter((t) => t.bike).length;
  if (bikes) tabs.push([BIKE_LIST, bikes]);

  const [chosen, choose] = useState(start.list || ALL);
  const tab = tabs.some(([t]) => t === chosen) ? chosen : ALL;

  // Geteilter Text steckt schon im Eingabefeld und soll beim Neuladen nicht wiederkommen
  useEffect(() => {
    if (window.location.search) window.history.replaceState(null, "", "/todo");
    const onVisible = () => document.visibilityState === "visible" && router.refresh();
    document.addEventListener("visibilitychange", onVisible);
    return () => document.removeEventListener("visibilitychange", onVisible);
  }, [router]);

  useEffect(() => {
    if (!undo) return;
    const t = setTimeout(() => setUndo(null), 7000);
    return () => clearTimeout(t);
  }, [undo]);

  const run: Run = (action, after, id) =>
    begin(async () => {
      if (id) hide(id);
      try {
        const r = await action();
        setError("error" in r ? r.error : null);
        if ("ok" in r) after?.();
      } catch {
        setError("Keine Verbindung. Versuch es noch mal.");
      }
    });

  const complete = (t: Todo) =>
    run(
      () => completeTodo(t.id, !!t.bike),
      () => setUndo({ text: t.wiederholung ? "Erledigt, kommt wieder" : "Erledigt", todo: t }),
      t.id
    );

  const shown =
    tab === ALL ? open : tab === DATES ? open.filter((t) => t.uhrzeit) : open.filter((t) => t.liste === tab);

  return (
    <div className="pb-20 pt-2">
      <h1 className="mb-3 text-3xl font-extrabold uppercase tracking-tight">To-do</h1>

      <QuickAdd tab={tab} today={today} pending={pending} run={run} start={start} />

      {error && (
        <p role="alert" className="mt-3 text-[13px] text-[#E0603A]">
          {error}
        </p>
      )}

      <div className="-mx-4 mb-3 mt-3 flex gap-1.5 overflow-x-auto px-4 pb-1 [scrollbar-width:none]">
        {tabs.map(([name, n]) => (
          <button
            key={name}
            type="button"
            aria-pressed={name === tab}
            onClick={() => choose(name)}
            className={`shrink-0 rounded-full border px-3.5 py-2 text-[12.5px] font-semibold ${
              name === tab
                ? "border-[var(--copper)] bg-[var(--copper)] text-[#1A1209]"
                : "border-[var(--hairline)] text-[var(--text-dim)]"
            }`}
          >
            {name}
            {n > 0 && <span className="ml-1.5 font-mono text-[11px] opacity-70">{n}</span>}
          </button>
        ))}
      </div>

      {tab === SHOPPING_LIST ? (
        <Shopping items={shopping} pending={pending} run={run} />
      ) : (
        <>
          {tab === ALL && toBuy.length > 0 && (
            <button
              type="button"
              onClick={() => choose(SHOPPING_LIST)}
              className="mb-3 flex w-full items-center gap-3 rounded-2xl border border-dashed border-[var(--hairline)] px-4 py-3 text-left text-sm"
            >
              <span>🛒</span>
              <span className="min-w-0 flex-1 truncate">
                <b>{toBuy.length} einkaufen:</b> {toBuy.map((s) => s.name).join(", ")}
              </span>
              <span className="text-[var(--text-faint)]">›</span>
            </button>
          )}
          {groups(shown, today).map(([name, list]) => (
            <section key={name} className="mb-3 rounded-2xl border border-[var(--hairline)] bg-[var(--surface)] px-4 py-3">
              <h2 className={`${label} ${name === "Überfällig" ? "!text-[#E0603A]" : ""}`}>
                {name} · {list.length}
              </h2>
              <ul>
                {list.map((t) => (
                  <Row key={t.id} todo={t} today={today} lists={lists} pending={pending} run={run} onComplete={() => complete(t)} />
                ))}
              </ul>
            </section>
          ))}
          {shown.length === 0 && (
            <p className="py-8 text-center text-sm text-[var(--text-faint)]">
              {tab === DATES ? "Keine Termine. Schreib oben eine Uhrzeit dazu, z. B. „Zahnarzt 15.1. um 9“." : "Alles erledigt."}
            </p>
          )}
          {tab === ALL && closed.length > 0 && (
            <details className="mt-1">
              <summary className="cursor-pointer py-2 text-[12px] text-[var(--text-faint)]">Zuletzt erledigt · {closed.length}</summary>
              <ul className="rounded-2xl border border-[var(--hairline)] bg-[var(--surface)] px-4">
                {closed.map((t) => (
                  <li key={t.id} className="flex items-center gap-3 border-b border-[var(--hairline)] py-2.5 last:border-0">
                    <Check checked name={t.titel} onClick={() => run(() => reopenTodo(t.id, false, t.faellig))} />
                    <span className="min-w-0 flex-1 text-sm text-[var(--text-faint)] line-through">{t.titel}</span>
                  </li>
                ))}
              </ul>
              <button
                type="button"
                className={`${ghost} mt-2`}
                onClick={() => {
                  if (confirm("Alle erledigten To-dos endgültig löschen?")) run(clearDone);
                }}
              >
                Erledigte löschen
              </button>
            </details>
          )}
        </>
      )}

      {undo && (
        <div
          role="status"
          className="fixed inset-x-4 bottom-4 z-40 mx-auto flex max-w-md items-center gap-3 rounded-2xl border border-[var(--hairline)] bg-[var(--surface-raised)] py-2 pl-4 pr-2 text-sm shadow-xl"
        >
          <span className="min-w-0 flex-1 truncate">
            {undo.text}: {undo.todo.titel}
          </span>
          <button
            type="button"
            className="shrink-0 rounded-lg px-3 py-2 font-bold text-[var(--copper)]"
            onClick={() => {
              const t = undo.todo;
              run(() => reopenTodo(t.id, !!t.bike, t.faellig), () => setUndo(null));
            }}
          >
            Rückgängig
          </button>
        </div>
      )}
    </div>
  );
}

function QuickAdd({ tab, today, pending, run, start }: { tab: string; today: string; pending: boolean; run: Run; start: Start }) {
  const [value, setValue] = useState(start.text);
  const input = useRef<HTMLInputElement>(null);
  const parsed = parseTodo(value, today);
  // „#einkauf Milch, Eier“ geht von überall
  const shop = tab === SHOPPING_LIST || parsed.liste?.toLowerCase() === "einkauf";
  const shopText = value.replace(/(^|\s)#einkauf(?=\s|$)/i, " ").trim();
  const special = [ALL, DATES, SHOPPING_LIST, BIKE_LIST].includes(tab);
  const liste = parsed.liste ?? (special ? DEFAULT_LIST : tab);

  useEffect(() => {
    if (start.focus) input.current?.focus();
  }, [start.focus]);

  const hints = shop
    ? parseShopping(shopText).map((i) => (i.amount ? `${i.amount} ${i.name}` : i.name))
    : [
        parsed.faellig && `📅 ${dueLabel(parsed.faellig, today)}${parsed.uhrzeit ? `, ${parsed.uhrzeit} Uhr` : ""}`,
        parsed.wiederholung && `🔁 ${REPEAT[parsed.wiederholung]}`,
        parsed.wichtig && "❗ wichtig",
        `📁 ${liste}`,
      ].filter(Boolean);

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        if (!value.trim()) return;
        const clear = () => {
          setValue("");
          input.current?.focus();
        };
        if (shop) run(() => addShopping(shopText), clear);
        else run(() => saveTodo(null, { ...parsed, liste, notiz: null }), clear);
      }}
    >
      <div className="flex gap-2">
        <input
          ref={input}
          value={value}
          onChange={(e) => setValue(e.target.value)}
          maxLength={500}
          enterKeyHint="done"
          autoComplete="off"
          placeholder={tab === SHOPPING_LIST ? "Milch, 6 Eier, 500 g Mehl" : "Zahnarzt 15.1. um 9"}
          aria-label={tab === SHOPPING_LIST ? "Neuer Einkauf" : "Neues To-do"}
          className={`${field} flex-1 !bg-[var(--surface)] !text-base`}
        />
        <button type="submit" disabled={pending} aria-label="Hinzufügen" className={`${primary} text-lg`}>
          +
        </button>
      </div>
      {value.trim() ? (
        <p aria-live="polite" className="mt-2 flex flex-wrap gap-1.5 text-[12px] text-[var(--text-dim)]">
          {hints.map((h, i) => (
            <span key={i} className="rounded-full bg-[var(--surface-raised)] px-2.5 py-1">
              {h}
            </span>
          ))}
        </p>
      ) : (
        <p className="mt-2 text-[12px] text-[var(--text-faint)]">
          {tab === SHOPPING_LIST
            ? "Mehrere Sachen mit Komma trennen."
            : "Versteht: morgen, Freitag 18 Uhr, jeden Montag, ! für wichtig, #Liste"}
        </p>
      )}
    </form>
  );
}

function Check({ checked, name, onClick }: { checked: boolean; name: string; onClick: () => void }) {
  return (
    <button
      type="button"
      role="checkbox"
      aria-checked={checked}
      aria-label={name}
      onClick={onClick}
      className="-m-2.5 shrink-0 p-2.5"
    >
      <span
        className={`flex h-[22px] w-[22px] items-center justify-center rounded-md border-2 text-[14px] font-black ${
          checked ? "border-[var(--good)] bg-[var(--good)] text-[#0D1A0A]" : "border-[var(--text-faint)] text-transparent"
        }`}
      >
        ✓
      </span>
    </button>
  );
}

function Row({
  todo: t,
  today,
  lists,
  pending,
  run,
  onComplete,
}: {
  todo: Todo;
  today: string;
  lists: string[];
  pending: boolean;
  run: Run;
  onComplete: () => void;
}) {
  const [editing, setEditing] = useState(false);
  const late = !!t.faellig && t.faellig < today;
  const meta = [
    t.faellig && dueLabel(t.faellig, today) + (t.uhrzeit ? `, ${t.uhrzeit}` : ""),
    t.wiederholung && `🔁 ${REPEAT[t.wiederholung]}`,
    t.bike ? `🏍️ ${t.bike}` : t.liste,
  ].filter(Boolean);

  return (
    <li className="border-b border-[var(--hairline)] py-2.5 last:border-0">
      <div className="flex items-start gap-3">
        <Check checked={false} name={t.titel} onClick={onComplete} />
        <button type="button" aria-expanded={editing} onClick={() => setEditing(!editing)} className="min-w-0 flex-1 text-left">
          <span className="block break-words text-[15px] leading-snug">
            {t.wichtig && <b className="text-[var(--copper)]">Wichtig: </b>}
            {t.titel}
          </span>
          <span className={`block font-mono text-[11.5px] ${late ? "text-[#E0603A]" : "text-[var(--steel)]"}`}>{meta.join(" · ")}</span>
          {t.notiz && !editing && <span className="block truncate text-[12.5px] text-[var(--text-faint)]">{t.notiz}</span>}
        </button>
        {t.faellig && t.faellig <= today && !editing && (
          <button
            type="button"
            disabled={pending}
            aria-label={`${t.titel} auf morgen verschieben`}
            onClick={() => run(() => moveTodo(t.id, !!t.bike, addDays(today, 1)))}
            className={`${ghost} shrink-0 !px-2.5`}
          >
            → morgen
          </button>
        )}
      </div>
      {editing &&
        (t.bike ? (
          <div className="mt-2 pl-[34px] text-[13px] text-[var(--text-dim)]">
            {t.notiz && <p className="mb-2">{t.notiz}</p>}
            <Link href="/bikes" className={`${ghost} inline-block`}>
              Unter Bikes bearbeiten
            </Link>
          </div>
        ) : (
          <EditForm
            todo={t}
            lists={lists}
            pending={pending}
            onSave={(v) => run(() => saveTodo(t.id, v), () => setEditing(false))}
            onDelete={() => {
              if (confirm(`„${t.titel}“ löschen?`)) run(() => deleteTodo(t.id));
            }}
          />
        ))}
    </li>
  );
}

function EditForm({
  todo,
  lists,
  pending,
  onSave,
  onDelete,
}: {
  todo: Todo;
  lists: string[];
  pending: boolean;
  onSave: (v: TodoInput) => void;
  onDelete: () => void;
}) {
  const [due, setDue] = useState(todo.faellig ?? "");
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        const f = new FormData(e.currentTarget);
        const str = (k: string) => String(f.get(k) ?? "").trim();
        onSave({
          titel: str("titel"),
          notiz: str("notiz") || null,
          liste: str("liste") || DEFAULT_LIST,
          wichtig: f.get("wichtig") === "on",
          faellig: due || null,
          uhrzeit: str("uhrzeit") || null,
          wiederholung: (str("wiederholung") || null) as Repeat | null,
        });
      }}
      className="mt-3 grid grid-cols-2 gap-2 text-[12px] text-[var(--text-faint)]"
    >
      <label className="col-span-2">
        Aufgabe
        <input name="titel" required maxLength={200} defaultValue={todo.titel} className={field} />
      </label>
      <label>
        Datum
        <input type="date" value={due} onChange={(e) => setDue(e.target.value)} className={field} />
      </label>
      <label>
        Uhrzeit
        <input name="uhrzeit" type="time" disabled={!due} defaultValue={todo.uhrzeit ?? ""} className={`${field} disabled:opacity-40`} />
      </label>
      <label>
        Wiederholen
        <select name="wiederholung" disabled={!due} defaultValue={todo.wiederholung ?? ""} className={`${field} disabled:opacity-40`}>
          <option value="">nie</option>
          {Object.entries(REPEAT).map(([k, v]) => (
            <option key={k} value={k}>
              {v}
            </option>
          ))}
        </select>
      </label>
      <label>
        Liste
        <input name="liste" list="todo-listen" maxLength={30} defaultValue={todo.liste} className={field} />
        <datalist id="todo-listen">
          {lists.map((l) => (
            <option key={l} value={l} />
          ))}
        </datalist>
      </label>
      <label className="col-span-2">
        Notiz
        <textarea name="notiz" rows={2} maxLength={1000} defaultValue={todo.notiz ?? ""} className={field} />
      </label>
      <label className="col-span-2 flex items-center gap-2 py-1 text-sm text-[var(--text)]">
        <input name="wichtig" type="checkbox" defaultChecked={todo.wichtig} className="h-5 w-5 accent-[var(--copper)]" />
        Wichtig
      </label>
      {todo.faellig && (
        <a
          href={calendarUrl({ ...todo, faellig: todo.faellig })}
          target="_blank"
          rel="noopener noreferrer"
          className={`${ghost} col-span-2 text-center`}
        >
          In Google Kalender eintragen (mit Erinnerung)
        </a>
      )}
      <div className="col-span-2 flex justify-between gap-2">
        <button type="submit" disabled={pending} className={primary}>
          Speichern
        </button>
        <button type="button" onClick={onDelete} className={ghost}>
          Löschen
        </button>
      </div>
    </form>
  );
}

function Shopping({ items, pending, run }: { items: ShoppingListItem[]; pending: boolean; run: Run }) {
  const [flips, flip] = useOptimistic<Record<string, boolean>, [string, boolean]>({}, (s, [id, on]) => ({ ...s, [id]: on }));
  const list = items
    .map((i) => ({ ...i, checked: flips[i.id] ?? i.checked }))
    .sort((a, b) => Number(a.checked) - Number(b.checked));

  if (!list.length) return <p className="py-8 text-center text-sm text-[var(--text-faint)]">Die Einkaufsliste ist leer.</p>;
  return (
    <>
      <ul className="rounded-2xl border border-[var(--hairline)] bg-[var(--surface)] px-4">
        {list.map((i) => (
          <li key={i.id} className="flex items-center gap-3 border-b border-[var(--hairline)] py-3 last:border-0">
            <Check
              checked={i.checked}
              name={i.name}
              onClick={() =>
                run(async () => {
                  flip([i.id, !i.checked]);
                  return checkShopping(i.id, !i.checked);
                })
              }
            />
            <span className={`min-w-0 flex-1 break-words text-[15px] ${i.checked ? "text-[var(--text-faint)] line-through" : ""}`}>{i.name}</span>
            {i.amount && <span className="font-mono text-[12.5px] text-[var(--steel)]">{i.amount}</span>}
          </li>
        ))}
      </ul>
      {list.some((i) => i.checked) && (
        <button type="button" disabled={pending} onClick={() => run(clearShopping)} className={`${ghost} mt-3 w-full`}>
          Abgehakte entfernen
        </button>
      )}
    </>
  );
}
