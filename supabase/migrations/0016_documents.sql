-- Meine Dokumente: wichtige Dateien (Verträge, Ausweise, Zeugnisse …).
-- Im Supabase SQL Editor einmal ausführen. Kann mehrfach laufen.
-- Die Dateien liegen im privaten Bucket "documents" unter <user_id>/<id>.

insert into storage.buckets (id, name, public, file_size_limit)
values ('documents', 'documents', false, 26214400)
on conflict (id) do nothing;

drop policy if exists "documents_all_own" on storage.objects;
create policy "documents_all_own"
  on storage.objects for all
  using (bucket_id = 'documents' and auth.uid()::text = (storage.foldername(name))[1])
  with check (bucket_id = 'documents' and auth.uid()::text = (storage.foldername(name))[1]);

create table if not exists public.documents (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null default auth.uid() references auth.users(id) on delete cascade,
  name        text not null check (char_length(name) between 1 and 200),
  kategorie   text not null default 'Sonstiges',
  datei       text not null,                      -- ursprünglicher Dateiname, für den Download
  mime        text,
  bytes       bigint not null default 0,
  created_at  timestamptz not null default now()
);
create index if not exists documents_user_idx on public.documents (user_id, created_at desc);

alter table public.documents enable row level security;
drop policy if exists "documents_own" on public.documents;
create policy "documents_own" on public.documents for all
  using (auth.uid() = user_id) with check (auth.uid() = user_id);
