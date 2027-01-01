-- Kassenbuch: jeder nur seine eigenen Zeilen. Vorerst nur für den Admin freigeschaltet.
create table public.kassenbuch (
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  id text not null,
  data jsonb not null,
  updated_at timestamptz not null default now(),
  deleted boolean not null default false,
  primary key (user_id, id)
);
alter table public.kassenbuch enable row level security;
create policy "nur eigene Zeilen, vorerst Admin" on public.kassenbuch for all to authenticated
  using (public.ist_admin() and user_id = (select auth.uid()))
  with check (public.ist_admin() and user_id = (select auth.uid()));
revoke all on public.kassenbuch from anon;

-- Belegfotos: privat, je Konto ein Ordner
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
  values ('belege', 'belege', false, 2097152, array['image/jpeg']);
create policy "Belege nur eigene" on storage.objects for all to authenticated
  using (bucket_id = 'belege' and public.ist_admin() and (storage.foldername(name))[1] = (select auth.uid())::text)
  with check (bucket_id = 'belege' and public.ist_admin() and (storage.foldername(name))[1] = (select auth.uid())::text);

grant select, insert, update, delete on public.kassenbuch to authenticated;
