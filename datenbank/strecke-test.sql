-- Rechtetest Strecke, alles wird zurückgerollt. Das Ergebnis steht in der letzten Abfrage.
begin;
create temp table ergebnis (pruefung text, ok boolean) on commit drop;
grant all on ergebnis to authenticated, anon;
do $$
declare a uuid; b uuid; n int; ok boolean;
begin
  select user_id into a from public.mitglieder where rolle = 'admin' limit 1;
  select user_id into b from public.mitglieder where rolle <> 'admin' limit 1;

  set local role authenticated;
  perform set_config('request.jwt.claims', json_build_object('sub', b, 'role', 'authenticated')::text, true);
  insert into public.strecke (id, data) values ('test-b', '{}');
  insert into storage.objects (bucket_id, name) values ('strecke-fotos', b || '/test.jpg');
  select count(*) into n from public.strecke where id = 'test-b';
  insert into ergebnis values ('Mitglied sieht eigene Zeile', n = 1);
  begin insert into public.strecke (user_id, id, data) values (a, 'test-fremd', '{}'); ok := false;
  exception when insufficient_privilege then ok := true; end;
  insert into ergebnis values ('Mitglied kann nicht für andere schreiben', ok);
  begin insert into storage.objects (bucket_id, name) values ('strecke-fotos', a || '/fremd.jpg'); ok := false;
  exception when insufficient_privilege then ok := true; end;
  insert into ergebnis values ('Mitglied kann kein Foto in fremden Ordner legen', ok);

  perform set_config('request.jwt.claims', json_build_object('sub', a, 'role', 'authenticated')::text, true);
  select count(*) into n from public.strecke where user_id = b;
  insert into ergebnis values ('Admin sieht fremde Zeilen nicht', n = 0);
  select count(*) into n from storage.objects where bucket_id = 'strecke-fotos' and name = b || '/test.jpg';
  insert into ergebnis values ('Admin sieht fremde Fotos nicht', n = 0);
  update public.strecke set deleted = true where user_id = b;
  get diagnostics n = row_count;
  insert into ergebnis values ('Admin kann fremde Zeilen nicht ändern', n = 0);
  delete from public.strecke where user_id = b;
  get diagnostics n = row_count;
  insert into ergebnis values ('Admin kann fremde Zeilen nicht löschen', n = 0);

  perform set_config('request.jwt.claims', json_build_object('sub', gen_random_uuid(), 'role', 'authenticated')::text, true);
  begin insert into public.strecke (id, data) values ('test-x', '{}'); ok := false;
  exception when insufficient_privilege or foreign_key_violation then ok := true; end;
  insert into ergebnis values ('Nicht-Mitglied kann nicht schreiben', ok);

  set local role anon;
  begin select count(*) into n from public.strecke; ok := false;
  exception when insufficient_privilege then ok := true; end;
  insert into ergebnis values ('Ohne Anmeldung kein Zugriff', ok);
  reset role;
end $$;
select * from ergebnis;
rollback;
