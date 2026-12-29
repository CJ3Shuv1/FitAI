"use client";

import { useState, useTransition } from "react";
import { BIKE_STATUS, type Bike, type BikeInput, type BikeStatus, type BikeTask } from "@/lib/bikes/types";
import { addBikeTask, deleteBike, deleteBikeTask, saveBike, toggleBikeTask } from "./actions";

const field =
  "w-full min-w-0 rounded-lg border border-[var(--hairline)] bg-[var(--bg)] p-2.5 text-sm text-[var(--text)] [color-scheme:dark] outline-none focus:border-[var(--copper)]";
const ghost = "rounded-lg border border-[var(--hairline)] px-3 py-2 text-[12px] font-semibold text-[var(--text-dim)]";
const primary = "rounded-lg bg-[var(--copper)] px-4 py-2 text-sm font-bold text-[#1A1209] disabled:opacity-60";

const kmFmt = new Intl.NumberFormat("de-DE");
const monthFmt = new Intl.DateTimeFormat("de-DE", { month: "2-digit", year: "numeric", timeZone: "UTC" });
const dayFmt = new Intl.DateTimeFormat("de-DE", { day: "2-digit", month: "2-digit", year: "2-digit", timeZone: "UTC" });

type Run = (action: () => Promise<{ ok: true } | { error: string }>, after?: () => void) => void;

export default function BikeBoard({ bikes, tasks }: { bikes: Bike[]; tasks: BikeTask[] }) {
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);

  const run: Run = (action, after) =>
    start(async () => {
      try {
        const r = await action();
        setError("error" in r ? r.error : null);
        if ("ok" in r) after?.();
      } catch {
        setError("Keine Verbindung. Versuch es noch mal.");
      }
    });

  return (
    <div className="pb-4 pt-2">
      <div className="mb-4 flex items-center justify-between gap-3">
        <h1 className="text-3xl font-extrabold uppercase tracking-tight">Bikes</h1>
        <button type="button" onClick={() => setAdding(!adding)} className={ghost}>
          {adding ? "Abbrechen" : "+ Bike"}
        </button>
      </div>

      {error && (
        <p role="alert" className="mb-3 text-[13px] text-[#E0603A]">
          {error}
        </p>
      )}

      {adding && (
        <div className="mb-3 rounded-2xl border border-[var(--hairline)] bg-[var(--surface)] p-4">
          <BikeForm pending={pending} onSave={(b) => run(() => saveBike(null, b), () => setAdding(false))} />
        </div>
      )}

      <div className="space-y-3">
        {bikes.map((b) => (
          <BikeCard key={b.id} bike={b} tasks={tasks.filter((t) => t.bike_id === b.id)} pending={pending} run={run} />
        ))}
        {bikes.length === 0 && !adding && (
          <p className="text-sm text-[var(--text-faint)]">Noch kein Motorrad eingetragen.</p>
        )}
      </div>
    </div>
  );
}

function BikeCard({ bike, tasks, pending, run }: { bike: Bike; tasks: BikeTask[]; pending: boolean; run: Run }) {
  const [editing, setEditing] = useState(false);
  const [title, setTitle] = useState("");
  const [due, setDue] = useState("");
  const open = tasks.filter((t) => !t.erledigt_am);
  const done = tasks.filter((t) => t.erledigt_am);

  const facts = [
    bike.baujahr && `Bj. ${bike.baujahr}`,
    bike.km !== null && `${kmFmt.format(bike.km)} km`,
    `HU ${bike.hu_bis ? monthFmt.format(new Date(bike.hu_bis)) : "prüfen"}`,
  ].filter(Boolean);

  return (
    <section className="rounded-2xl border border-[var(--hairline)] bg-[var(--surface)] p-4">
      <div className="flex items-start gap-3">
        <div className="min-w-0 flex-1">
          <h2 className="text-lg font-extrabold leading-tight">{bike.name}</h2>
          {bike.modell && <p className="text-[13px] text-[var(--text-dim)]">{bike.modell}</p>}
          <p className="mt-1 font-mono text-[11.5px] text-[var(--steel)]">{facts.join(" · ")}</p>
        </div>
        <span
          className={`shrink-0 rounded-full border px-2.5 py-1 text-[11px] font-bold ${
            bike.status === "behalten"
              ? "border-[var(--good)] text-[var(--good)]"
              : bike.status === "verkaufen"
                ? "border-[var(--copper)] text-[var(--copper)]"
                : "border-[var(--hairline)] text-[var(--text-faint)]"
          }`}
        >
          {BIKE_STATUS[bike.status]}
        </span>
      </div>

      {editing ? (
        <div className="mt-3 border-t border-[var(--hairline)] pt-3">
          <BikeForm
            bike={bike}
            pending={pending}
            onSave={(b) => run(() => saveBike(bike.id, b), () => setEditing(false))}
            onDelete={() => {
              if (confirm(`${bike.name} mit allen Aufgaben löschen?`)) run(() => deleteBike(bike.id));
            }}
          />
        </div>
      ) : (
        bike.notiz && <p className="mt-2 whitespace-pre-line text-[13px] text-[var(--text-dim)]">{bike.notiz}</p>
      )}

      <h3 className="mb-1 mt-4 font-mono text-[10px] uppercase tracking-[0.16em] text-[var(--text-faint)]">
        {open.length ? `Zu tun · ${open.length}` : "Nichts offen"}
      </h3>
      <ul>
        {open.map((t) => (
          <TaskRow key={t.id} task={t} run={run} />
        ))}
      </ul>

      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (!title.trim()) return;
          run(
            () => addBikeTask(bike.id, title, due || null),
            () => {
              setTitle("");
              setDue("");
            }
          );
        }}
        className="mt-2 flex gap-2"
      >
        <input
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          placeholder="Neue Aufgabe"
          aria-label={`Neue Aufgabe für ${bike.name}`}
          className={`${field} flex-1`}
        />
        {title.trim() && (
          <input
            type="date"
            value={due}
            onChange={(e) => setDue(e.target.value)}
            aria-label="Fällig am"
            className={`${field} !w-[8.6rem] shrink-0`}
          />
        )}
        <button type="submit" disabled={pending} aria-label="Aufgabe hinzufügen" className={primary}>
          +
        </button>
      </form>

      <div className="mt-3 flex items-start justify-between gap-3">
        {done.length ? (
          <details className="min-w-0 flex-1">
            <summary className="cursor-pointer py-2 text-[12px] text-[var(--text-faint)]">Erledigt · {done.length}</summary>
            <ul>
              {done.map((t) => (
                <TaskRow key={t.id} task={t} run={run} />
              ))}
            </ul>
          </details>
        ) : (
          <span />
        )}
        <button type="button" onClick={() => setEditing(!editing)} className={ghost}>
          {editing ? "Abbrechen" : "Bearbeiten"}
        </button>
      </div>
    </section>
  );
}

function TaskRow({ task, run }: { task: BikeTask; run: Run }) {
  const checked = !!task.erledigt_am;
  return (
    <li className="flex items-start gap-3 border-b border-[var(--hairline)] py-2.5 last:border-0">
      <button
        type="button"
        role="checkbox"
        aria-checked={checked}
        aria-label={task.titel}
        onClick={() => run(() => toggleBikeTask(task.id, !checked))}
        className={`flex h-[22px] w-[22px] shrink-0 items-center justify-center rounded-md border-2 text-[14px] font-black ${
          checked ? "border-[var(--good)] bg-[var(--good)] text-[#0D1A0A]" : "border-[var(--hairline)] text-transparent"
        }`}
      >
        ✓
      </button>
      <div className={`min-w-0 flex-1 text-sm ${checked ? "text-[var(--text-faint)] line-through" : ""}`}>
        {task.wichtig && !checked && <b className="text-[var(--copper)]">Wichtig: </b>}
        {task.titel}
        {task.faellig && !checked && (
          <span className="ml-2 whitespace-nowrap font-mono text-[11.5px] text-[var(--steel)]">
            bis {dayFmt.format(new Date(task.faellig))}
          </span>
        )}
        {task.notiz && !checked && <p className="mt-0.5 text-[12.5px] text-[var(--text-faint)]">{task.notiz}</p>}
      </div>
      <button
        type="button"
        aria-label={`${task.titel} löschen`}
        onClick={() => {
          if (checked || confirm(`„${task.titel}“ löschen?`)) run(() => deleteBikeTask(task.id));
        }}
        className="-my-1 px-2 py-1 text-[var(--text-faint)]"
      >
        ✕
      </button>
    </li>
  );
}

function BikeForm({
  bike,
  pending,
  onSave,
  onDelete,
}: {
  bike?: Bike;
  pending: boolean;
  onSave: (b: BikeInput) => void;
  onDelete?: () => void;
}) {
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        const f = new FormData(e.currentTarget);
        const str = (k: string) => String(f.get(k) ?? "").trim();
        const num = (k: string) => (str(k) ? Number(str(k)) : null);
        onSave({
          name: str("name"),
          modell: str("modell") || null,
          baujahr: num("baujahr"),
          km: num("km"),
          status: str("status") as BikeStatus,
          hu_bis: str("hu") ? `${str("hu")}-01` : null,
          notiz: str("notiz") || null,
        });
      }}
      className="grid grid-cols-2 gap-2 text-[12px] text-[var(--text-faint)]"
    >
      <label className="col-span-2">
        Name
        <input name="name" required maxLength={80} defaultValue={bike?.name} className={field} />
      </label>
      <label className="col-span-2">
        Modell
        <input name="modell" maxLength={80} defaultValue={bike?.modell ?? ""} className={field} />
      </label>
      <label>
        Baujahr
        <input name="baujahr" type="number" min={1900} max={2100} defaultValue={bike?.baujahr ?? ""} className={field} />
      </label>
      <label>
        Kilometer
        <input name="km" type="number" min={0} max={2000000} defaultValue={bike?.km ?? ""} className={field} />
      </label>
      <label>
        Status
        <select name="status" defaultValue={bike?.status ?? "behalten"} className={field}>
          {Object.entries(BIKE_STATUS).map(([k, v]) => (
            <option key={k} value={k}>
              {v}
            </option>
          ))}
        </select>
      </label>
      <label>
        HU bis (Jahr-Monat)
        <input
          name="hu"
          type="month"
          placeholder="2027-12"
          pattern="\d{4}-\d{2}"
          defaultValue={bike?.hu_bis?.slice(0, 7) ?? ""}
          className={field}
        />
      </label>
      <label className="col-span-2">
        Notiz
        <textarea name="notiz" rows={4} maxLength={1000} defaultValue={bike?.notiz ?? ""} className={field} />
      </label>
      <div className="col-span-2 flex justify-between gap-2">
        <button type="submit" disabled={pending} className={primary}>
          Speichern
        </button>
        {onDelete && (
          <button type="button" onClick={onDelete} className={ghost}>
            Bike löschen
          </button>
        )}
      </div>
    </form>
  );
}
