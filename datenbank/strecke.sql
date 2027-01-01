-- Strecke: jedes Mitglied nur seine eigenen Abschüsse (auch der Admin sieht fremde nicht).
create table public.strecke (
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  id text not null,
  data jsonb not null,
  updated_at timestamptz not null default now(),
  deleted boolean not null default false,
  primary key (user_id, id)
);
alter table public.strecke enable row level security;
create policy "nur eigene Zeilen" on public.strecke for all to authenticated
  using (public.ist_mitglied() and user_id = (select auth.uid()))
  with check (public.ist_mitglied() and user_id = (select auth.uid()));
revoke all on public.strecke from anon;
grant select, insert, update, delete on public.strecke to authenticated;

-- Fotos: privat, je Konto ein Ordner
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
  values ('strecke-fotos', 'strecke-fotos', false, 5242880, array['image/jpeg']);
create policy "Streckenfotos nur eigene" on storage.objects for all to authenticated
  using (bucket_id = 'strecke-fotos' and public.ist_mitglied() and (storage.foldername(name))[1] = (select auth.uid())::text)
  with check (bucket_id = 'strecke-fotos' and public.ist_mitglied() and (storage.foldername(name))[1] = (select auth.uid())::text);
