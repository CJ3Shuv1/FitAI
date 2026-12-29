-- Finanzplan: fertige HTML-Seite, die in Claude gepflegt wird. Claude schreibt
-- jede neue Fassung über den Supabase-Connector hierher, die App zeigt sie an.
-- Im Supabase SQL Editor einmal ausführen. Kann mehrfach laufen.
-- Die alten Tabellen fin_* bleiben bestehen, die App nutzt sie nicht mehr.

create table if not exists public.fin_plan (
  user_id     uuid primary key default auth.uid() references auth.users(id) on delete cascade,
  html        text not null,
  updated_at  timestamptz not null default now()
);

-- Zeitstempel immer selbst setzen: Die App erkennt daran eine neue Fassung.
create or replace function public.fin_plan_touch() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.updated_at := now();
  return new;
end $$;

drop trigger if exists fin_plan_touch on public.fin_plan;
create trigger fin_plan_touch before insert or update on public.fin_plan
  for each row execute function public.fin_plan_touch();

alter table public.fin_plan enable row level security;
drop policy if exists "fin_plan_own" on public.fin_plan;
create policy "fin_plan_own" on public.fin_plan for all
  using (auth.uid() = user_id) with check (auth.uid() = user_id);
