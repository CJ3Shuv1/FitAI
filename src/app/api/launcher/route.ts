import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { normalizeName } from "@/lib/exerciseSync";
import { routeText, type Target } from "@/lib/launcher/route";
import { finishTodo } from "@/lib/todo/complete";
import { dueLabel, todayKey } from "@/lib/todo/dates";
import { BIKE_LIST, DEFAULT_LIST, SHOPPING_LIST } from "@/lib/todo/types";

// Zugang für den Android-Launcher: Anmeldung mit Token, sonst gelten dieselben
// Datenbankregeln wie in der App (jeder sieht nur seine eigenen Zeilen).

type Undo = { t: string; id: string; set: Record<string, unknown> | null };
type Calendar = { titel: string; von: string; bis: string; uhrzeit: string | null; wiederholung: string | null };
type Added = { message: string; undo?: Undo[]; calendar?: Calendar; claude?: { project: string | null; text: string } };

/** Was „Rückgängig“ anfassen darf. */
const UNDO: Record<string, string[]> = {
  todos: ["erledigt_am", "faellig"],
  bike_tasks: ["erledigt_am"],
  shopping_list_items: [],
  nutrition_entries: ["text", "kcal"],
  weight_log: ["weight"],
  sleep_log: ["hours"],
  exercises: ["weight", "sets", "reps"],
};
const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

const reply = (body: unknown, status = 200) => Response.json(body, { status, headers: { "Cache-Control": "no-store" } });
const fail = (error: string, status = 400) => reply({ error }, status);
const str = (v: unknown, max: number) => (typeof v === "string" ? v.trim().slice(0, max) : "");

function connect(token?: string) {
  return createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    global: token ? { headers: { Authorization: `Bearer ${token}` } } : {},
  });
}

export async function POST(request: Request) {
  let body: Record<string, unknown>;
  try {
    body = await request.json();
  } catch {
    return fail("Ungültige Anfrage.");
  }
  if (!body || typeof body !== "object") return fail("Ungültige Anfrage.");

  if (body.op === "login" || body.op === "refresh") {
    const auth = connect().auth;
    const { data, error } =
      body.op === "login"
        ? await auth.signInWithPassword({ email: str(body.email, 200), password: typeof body.password === "string" ? body.password : "" })
        : await auth.refreshSession({ refresh_token: str(body.refresh, 500) });
    // Nur eine echte Ablehnung meldet ab, kein kurzer Ausfall
    if (error || !data.session)
      return !error || (error.status && error.status >= 400 && error.status < 500 && error.status !== 429)
        ? fail("E-Mail oder Passwort stimmt nicht.", 401)
        : fail("Anmeldung gerade nicht möglich.", 503);
    return reply({ access: data.session.access_token, refresh: data.session.refresh_token });
  }

  const token = /^Bearer (\S+)$/.exec(request.headers.get("authorization") ?? "")?.[1];
  if (!token) return fail("Nicht angemeldet.", 401);
  const db = connect(token);
  const { data: who, error: denied } = await db.auth.getUser(token);
  if (denied || !who.user) return denied && (!denied.status || denied.status >= 500) ? fail("FitAI ist gerade nicht erreichbar.", 503) : fail("Nicht angemeldet.", 401);
  const uid = who.user.id;

  try {
    if (body.op === "list") return reply(await list(db, uid));
    if (body.op === "add") {
      const text = str(body.text, 1000);
      if (!text) return fail("Bitte gib etwas ein.");
      const projects = Array.isArray(body.projects) ? body.projects.map((p) => str(p, 60)).filter(Boolean).slice(0, 40) : [];
      return reply(await add(db, uid, text, projects));
    }
    if (body.op === "done") {
      const id = str(body.id, 40);
      if (!UUID.test(id)) return fail("Aufgabe nicht gefunden.");
      const bike = body.bike === true;
      const { data: before } = await db.from(bike ? "bike_tasks" : "todos").select("faellig").eq("id", id).eq("user_id", uid).maybeSingle();
      check(await finishTodo(db, uid, id, bike));
      const set = bike ? { erledigt_am: null } : { erledigt_am: null, faellig: before?.faellig ?? null };
      return reply({ message: "Erledigt.", undo: [{ t: bike ? "bike_tasks" : "todos", id, set }] satisfies Undo[] });
    }
    if (body.op === "undo") {
      if (!Array.isArray(body.undo)) return fail("Ungültige Anfrage.");
      for (const u of (body.undo as Undo[]).slice(0, 60)) {
        const cols = u && Object.hasOwn(UNDO, u.t) ? UNDO[u.t] : null;
        if (!cols || !UUID.test(u.id)) return fail("Ungültige Anfrage.");
        const set = u.set && Object.fromEntries(cols.filter((c) => Object.hasOwn(u.set!, c)).map((c) => [c, u.set![c]]));
        const q = set ? db.from(u.t).update(set) : db.from(u.t).delete();
        check((await q.eq("id", u.id).eq("user_id", uid)).error);
      }
      return reply({ message: "Rückgängig gemacht." });
    }
    return fail("Ungültige Anfrage.");
  } catch (e) {
    console.error("launcher", e instanceof Error ? e.message : e);
    return fail("Speichern oder Laden hat nicht geklappt.", 500);
  }
}

function check(error: { message: string } | null) {
  if (error) throw new Error(error.message);
}

async function list(db: SupabaseClient, uid: string) {
  const cols = "id, titel, wichtig, faellig";
  const [todos, tasks, bikes, shopping] = await Promise.all([
    db.from("todos").select(`${cols}, uhrzeit`).eq("user_id", uid).is("erledigt_am", null).order("created_at"),
    db.from("bike_tasks").select(`${cols}, bike_id`).eq("user_id", uid).is("erledigt_am", null).order("created_at"),
    db.from("bikes").select("id, name").eq("user_id", uid),
    db.from("shopping_list_items").select("id").eq("user_id", uid).eq("checked", false),
  ]);
  check(todos.error ?? tasks.error ?? bikes.error ?? shopping.error);
  const today = todayKey();
  const names = new Map((bikes.data ?? []).map((b) => [b.id, b.name as string]));
  const all = [
    ...(todos.data ?? []).map((t) => ({ ...t, uhrzeit: (t.uhrzeit as string | null)?.slice(0, 5) ?? null, bike: null as string | null })),
    ...(tasks.data ?? []).map((t) => ({ ...t, uhrzeit: null, bike: names.get(t.bike_id) ?? "Bike" })),
  ];
  // Datum zuerst, dann Wichtiges, dann der Rest
  const key = (t: (typeof all)[number]) => `${t.faellig ?? "9999"} ${t.uhrzeit ?? "24:00"} ${t.wichtig ? 0 : 1}`;
  all.sort((a, b) => (key(a) < key(b) ? -1 : key(a) > key(b) ? 1 : 0));
  return {
    todos: all.slice(0, 60).map((t) => ({
      id: t.id,
      titel: t.titel,
      bike: !!t.bike,
      wichtig: t.wichtig,
      note: [t.faellig ? dueLabel(t.faellig, today) : t.bike, t.uhrzeit].filter(Boolean).join(" "),
    })),
    shopping: shopping.data?.length ?? 0,
  };
}

async function add(db: SupabaseClient, uid: string, text: string, projects: string[]): Promise<Added> {
  const [exercises, bikes] = await Promise.all([
    db.from("exercises").select("id, name, weight, sets, reps").eq("user_id", uid).order("position"),
    db.from("bikes").select("id, name").eq("user_id", uid),
  ]);
  check(exercises.error ?? bikes.error);
  const today = todayKey();
  const target = routeText(text, { today, projects, exercises: (exercises.data ?? []).map((e) => e.name), bikes: bikes.data ?? [] });
  return save(db, uid, target, today, exercises.data ?? []);
}

type ExerciseRow = { id: string; name: string; weight: number | null; sets: number | null; reps: number | null };

async function save(db: SupabaseClient, uid: string, x: Target, today: string, exercises: ExerciseRow[]): Promise<Added> {
  const de = (n: number) => String(n).replace(".", ",");
  switch (x.kind) {
    case "claude":
      return { message: x.project ? `Claude: ${x.project}` : "Claude", claude: { project: x.project, text: x.text } };

    case "event":
      return { message: `Termin: ${x.titel}`, calendar: { titel: x.titel, von: x.von, bis: x.bis, uhrzeit: null, wiederholung: null } };

    case "todo":
    case "bike": {
      const t = x.todo;
      const row: Record<string, unknown> = { user_id: uid, titel: t.titel.slice(0, 200), wichtig: t.wichtig, faellig: t.faellig };
      if (x.kind === "bike") row.bike_id = x.bikeId;
      else {
        const own = t.liste && ![BIKE_LIST, SHOPPING_LIST].some((l) => l.toLowerCase() === t.liste!.toLowerCase());
        Object.assign(row, {
          liste: own ? t.liste : DEFAULT_LIST,
          uhrzeit: t.uhrzeit,
          wiederholung: t.wiederholung,
          anker: t.wiederholung ? t.faellig : null,
        });
      }
      const table = x.kind === "bike" ? "bike_tasks" : "todos";
      const { data, error } = await db.from(table).insert(row).select("id").single();
      check(error);
      const when = t.faellig ? `, ${dueLabel(t.faellig, today)}${t.uhrzeit ? ` ${t.uhrzeit}` : ""}` : "";
      return {
        message: `${x.kind === "bike" ? x.bike : t.uhrzeit ? "Termin" : "To-do"}: ${t.titel}${when}`,
        undo: [{ t: table, id: data!.id, set: null }],
        ...(t.uhrzeit && t.faellig ? { calendar: { titel: t.titel, von: t.faellig, bis: t.faellig, uhrzeit: t.uhrzeit, wiederholung: t.wiederholung } } : {}),
      };
    }

    case "shopping": {
      const rows = x.items.slice(0, 60).map((i) => ({ user_id: uid, name: i.name.slice(0, 120), amount: i.amount }));
      const { data, error } = await db.from("shopping_list_items").insert(rows).select("id");
      check(error);
      return { message: `Einkauf: ${rows.map((r) => r.name).join(", ")}`, undo: data!.map((d) => ({ t: "shopping_list_items", id: d.id, set: null })) };
    }

    case "food": {
      const old = await db.from("nutrition_entries").select("id, text, kcal").eq("user_id", uid).eq("date", today).maybeSingle();
      check(old.error);
      const entry = {
        text: [old.data?.text?.trim(), x.text].filter(Boolean).join("\n"),
        ...(x.kcal ? { kcal: Number(old.data?.kcal ?? 0) + x.kcal } : {}),
        updated_at: new Date().toISOString(),
      };
      const { data, error } = await db.from("nutrition_entries").upsert({ user_id: uid, date: today, ...entry }, { onConflict: "user_id,date" }).select("id").single();
      check(error);
      return { message: `Ernährung: ${x.text}`, undo: [{ t: "nutrition_entries", id: data!.id, set: old.data ? { text: old.data.text, kcal: old.data.kcal } : null }] };
    }

    case "weight":
    case "sleep": {
      const [table, col, value] = x.kind === "weight" ? (["weight_log", "weight", x.kg] as const) : (["sleep_log", "hours", x.hours] as const);
      const old = await db.from(table).select("*").eq("user_id", uid).eq("date", today).maybeSingle();
      check(old.error);
      const { data, error } = await db.from(table).upsert({ user_id: uid, date: today, [col]: value }, { onConflict: "user_id,date" }).select("id").single();
      check(error);
      return {
        message: x.kind === "weight" ? `Gewicht: ${de(value)} kg` : `Schlaf: ${de(value)} Stunden`,
        undo: [{ t: table, id: data!.id, set: old.data ? { [col]: old.data[col] } : null }],
      };
    }

    case "exercise": {
      const norm = normalizeName(x.name);
      const same = exercises.filter((e) => normalizeName(e.name) === norm);
      const link = await db.from("exercise_links").select("status").eq("user_id", uid).eq("norm_name", norm).maybeSingle();
      check(link.error);
      // Wurde „nicht verbinden“ gewählt, ändert sich nur die erste Übung
      const rows = link.data?.status === "dismissed" ? same.slice(0, 1) : same;
      const set = { ...(x.weight ? { weight: x.weight } : {}), ...(x.sets ? { sets: x.sets, reps: x.reps } : {}) };
      for (const r of rows) check((await db.from("exercises").update(set).eq("id", r.id).eq("user_id", uid)).error);
      const parts = [x.weight && `${de(x.weight)} kg`, x.sets && `${x.sets} x ${x.reps}`].filter(Boolean);
      return {
        message: `Training: ${x.name}, ${parts.join(", ")}`,
        undo: rows.map((r) => ({ t: "exercises", id: r.id, set: { weight: r.weight, sets: r.sets, reps: r.reps } })),
      };
    }
  }
}
