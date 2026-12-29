-- To-dos und Termine (mit Uhrzeit). Der Einkauf bleibt in shopping_list_items. Kann mehrfach laufen.
create table if not exists public.todos (
  id           uuid primary key default gen_random_uuid(),
  user_id      uuid not null default auth.uid() references auth.users(id) on delete cascade,
  titel        text not null,
  notiz        text,
  liste        text not null default 'Alltag',
  wichtig      boolean not null default false,
  faellig      date,
  uhrzeit      time,                              -- gesetzt = Termin
  wiederholung text check (wiederholung in ('tag', 'woche', 'monat', 'jahr')),
  anker        date,                              -- Takt der Wiederholung, bleibt beim Verschieben gleich
  erledigt_am  timestamptz,
  created_at   timestamptz not null default now(),
  check (uhrzeit is null or faellig is not null),
  check (wiederholung is null or (faellig is not null and anker is not null))
);
create index if not exists todos_user on public.todos (user_id, erledigt_am);

alter table public.todos enable row level security;
drop policy if exists "todos_own" on public.todos;
create policy "todos_own" on public.todos for all
  using (auth.uid() = user_id) with check (auth.uid() = user_id);
