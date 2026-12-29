-- Sammlung und Bikes. Kann mehrfach laufen.

-- ---------------------------------------------------------------------
-- Sammlung: fertige HTML-Seite aus Claude (wie fin_plan). Kartendaten und
-- Bilder sind zu groß für eine Tabelle und liegen privat im Bucket
-- "collection" unter <user_id>/… (karten.json, img/k0.webp, …).
-- ---------------------------------------------------------------------
create table if not exists public.collection_page (
  user_id     uuid primary key default auth.uid() references auth.users(id) on delete cascade,
  html        text not null,
  karten      integer,                            -- Stückzahl für die Kachel im Hub
  store       jsonb not null default '{}'::jsonb, -- localStorage der Seite (Häkchen, Filter)
  updated_at  timestamptz not null default now()
);

-- Neue Fassung = neuer Zeitstempel. Gespeicherte Häkchen zählen nicht dazu,
-- sonst würde sich die Seite bei jedem Tippen neu laden.
create or replace function public.collection_page_touch() returns trigger
language plpgsql set search_path = '' as $$
begin
  if tg_op = 'UPDATE' and new.store is distinct from old.store then
    new.updated_at := old.updated_at;
  else
    new.updated_at := now();
  end if;
  return new;
end $$;

drop trigger if exists collection_page_touch on public.collection_page;
create trigger collection_page_touch before insert or update on public.collection_page
  for each row execute function public.collection_page_touch();

alter table public.collection_page enable row level security;
drop policy if exists "collection_page_own" on public.collection_page;
create policy "collection_page_own" on public.collection_page for all
  using (auth.uid() = user_id) with check (auth.uid() = user_id);

insert into storage.buckets (id, name, public)
values ('collection', 'collection', false)
on conflict (id) do nothing;

drop policy if exists "collection_all_own" on storage.objects;
create policy "collection_all_own"
  on storage.objects for all
  using (bucket_id = 'collection' and auth.uid()::text = (storage.foldername(name))[1])
  with check (bucket_id = 'collection' and auth.uid()::text = (storage.foldername(name))[1]);

-- Kurzlebige Schlüssel für die Edge Function "collection-upload". Claude legt
-- pro Aktualisierung einen an (nur der SHA-256 wird gespeichert). Ohne Policy
-- und ohne Rechte kommt über die API niemand an diese Tabelle.
create table if not exists public.collection_upload_tokens (
  token_hash  text primary key,
  user_id     uuid not null references auth.users(id) on delete cascade,
  expires_at  timestamptz not null default now() + interval '1 hour'
);
alter table public.collection_upload_tokens enable row level security;
revoke all on public.collection_upload_tokens from anon, authenticated;

-- ---------------------------------------------------------------------
-- Bikes
-- ---------------------------------------------------------------------
create table if not exists public.bikes (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null default auth.uid() references auth.users(id) on delete cascade,
  name        text not null,
  modell      text,
  baujahr     smallint,
  km          integer check (km >= 0),
  status      text not null default 'behalten' check (status in ('behalten', 'verkaufen', 'verkauft')),
  hu_bis      date,                               -- 1. des Monats, null = unbekannt
  notiz       text,
  sort        integer not null default 0,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  unique (id, user_id)
);

create table if not exists public.bike_tasks (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null default auth.uid() references auth.users(id) on delete cascade,
  bike_id     uuid not null,
  titel       text not null,
  notiz       text,
  wichtig     boolean not null default false,
  faellig     date,
  erledigt_am timestamptz,
  created_at  timestamptz not null default now(),
  -- zusammengesetzt, damit niemand Aufgaben an fremde Bikes hängt
  foreign key (bike_id, user_id) references public.bikes (id, user_id) on delete cascade
);
create index if not exists bike_tasks_bike on public.bike_tasks (bike_id, user_id);
create index if not exists bike_tasks_user on public.bike_tasks (user_id);
create index if not exists bikes_user on public.bikes (user_id);

alter table public.bikes      enable row level security;
alter table public.bike_tasks enable row level security;
drop policy if exists "bikes_own" on public.bikes;
create policy "bikes_own" on public.bikes for all
  using (auth.uid() = user_id) with check (auth.uid() = user_id);
drop policy if exists "bike_tasks_own" on public.bike_tasks;
create policy "bike_tasks_own" on public.bike_tasks for all
  using (auth.uid() = user_id) with check (auth.uid() = user_id);
