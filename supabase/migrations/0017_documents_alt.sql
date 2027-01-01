-- Meine Dokumente: Aufteilung in „Aktuell“ und „Alt“.
-- Im Supabase SQL Editor einmal ausführen. Kann mehrfach laufen.
alter table public.documents add column if not exists alt boolean not null default false;
