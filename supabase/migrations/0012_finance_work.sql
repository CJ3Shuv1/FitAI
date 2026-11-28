-- Finanzen und Berufshelfer.
-- Im Supabase SQL Editor einmal ausführen. Kann mehrfach laufen
-- (if not exists / drop policy if exists).

-- ---------------------------------------------------------------------
-- Finanzen (übernommen aus dem Finanzplaner, gleiche Spalten)
-- ---------------------------------------------------------------------

-- Vermögen und Schulden (Bilanz). Kredite sind Schulden mit Zins und Rate.
create table if not exists public.fin_posten (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null default auth.uid() references auth.users(id) on delete cascade,
  art         text not null check (art in ('vermoegen', 'schuld')),
  name        text not null,
  kategorie   text,
  betrag      numeric(14,2) not null default 0,   -- aktueller Wert bzw. Restschuld
  zins        numeric(7,3),                       -- Sollzins in % p. a. (nur Kredite)
  rate        numeric(12,2),                      -- monatliche Rate (nur Kredite)
  notiz       text,
  sort        integer not null default 0,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

-- Wiederkehrende Einnahmen und Ausgaben (Gehalt, Miete, Abos …)
create table if not exists public.fin_wiederkehrend (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null default auth.uid() references auth.users(id) on delete cascade,
  richtung    text not null check (richtung in ('ausgabe', 'einnahme')),
  name        text not null,
  kategorie   text,
  betrag      numeric(12,2) not null check (betrag >= 0),
  rhythmus    text not null default 'monatlich'
              check (rhythmus in ('monatlich', 'quartalsweise', 'halbjaehrlich', 'jaehrlich')),
  stichtag    smallint check (stichtag between 1 and 31),
  start       date,
  ende        date,
  aktiv       boolean not null default true,
  quelle      text not null default 'manuell' check (quelle in ('manuell', 'erkannt')),
  notiz       text,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

-- Monatlicher Stand für den Verlauf des Nettovermögens
create table if not exists public.fin_verlauf (
  user_id     uuid not null default auth.uid() references auth.users(id) on delete cascade,
  monat       date not null,                      -- immer der 1. des Monats
  vermoegen   numeric(14,2) not null,
  schulden    numeric(14,2) not null,
  primary key (user_id, monat)
);

alter table public.fin_posten        enable row level security;
alter table public.fin_wiederkehrend enable row level security;
alter table public.fin_verlauf       enable row level security;

drop policy if exists "fin_posten_own" on public.fin_posten;
create policy "fin_posten_own" on public.fin_posten for all
  using (auth.uid() = user_id) with check (auth.uid() = user_id);
drop policy if exists "fin_wiederkehrend_own" on public.fin_wiederkehrend;
create policy "fin_wiederkehrend_own" on public.fin_wiederkehrend for all
  using (auth.uid() = user_id) with check (auth.uid() = user_id);
drop policy if exists "fin_verlauf_own" on public.fin_verlauf;
create policy "fin_verlauf_own" on public.fin_verlauf for all
  using (auth.uid() = user_id) with check (auth.uid() = user_id);

-- ---------------------------------------------------------------------
-- Berufshelfer
-- ---------------------------------------------------------------------

-- Der Inhalt (Berufshelfer.json aus dem Lern-App-Generator) liegt NICHT im
-- Repo, sondern privat im Bucket "work-docs" unter <user_id>/berufshelfer.json.
insert into storage.buckets (id, name, public)
values ('work-docs', 'work-docs', false)
on conflict (id) do nothing;

drop policy if exists "work_docs_all_own" on storage.objects;
create policy "work_docs_all_own"
  on storage.objects for all
  using (bucket_id = 'work-docs' and auth.uid()::text = (storage.foldername(name))[1])
  with check (bucket_id = 'work-docs' and auth.uid()::text = (storage.foldername(name))[1]);

-- Merkliste: gemerkte Abschnitte mit eigener Notiz. block_id ist die
-- stabile Abschnitts-ID aus dem Generator (bleibt bei Neubau gleich).
create table if not exists public.work_bookmarks (
  user_id     uuid not null default auth.uid() references auth.users(id) on delete cascade,
  block_id    text not null,
  titel       text not null,
  ort         text,                               -- "Bereich › Kapitel"
  notiz       text,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  primary key (user_id, block_id)
);

alter table public.work_bookmarks enable row level security;
drop policy if exists "work_bookmarks_own" on public.work_bookmarks;
create policy "work_bookmarks_own" on public.work_bookmarks for all
  using (auth.uid() = user_id) with check (auth.uid() = user_id);
