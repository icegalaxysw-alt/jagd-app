-- Hundeausbildung: gemeinsame Fährten im Revier (in Supabase als Migration faehrten_im_revier ausgeführt).
-- Die Zugriffsregel der Tabelle faehrten bleibt unverändert: direkt lesen und ändern kann jeder nur eigene Zeilen.
-- Diese Funktion gibt zusätzlich nur lesend heraus:
--   art = 'faehrte'   fertig gelegte Fährten anderer Mitglieder des eigenen Reviers, ohne deren Nacharbeit und ohne Übungen
--   art = 'ergebnis'  Nacharbeiten anderer Mitglieder an den eigenen Fährten
create or replace function public.faehrten_im_revier()
returns table (art text, user_id uuid, name text, id text, data jsonb)
language sql stable security definer set search_path to ''
as $$
  select case when f.data ? 'von' then 'ergebnis' else 'faehrte' end,
         f.user_id, m.name, f.id,
         case when f.data ? 'von'
           then jsonb_build_object('von', f.data->'von', 'nach', f.data->'nach')
           else jsonb_build_object('rasse', f.data->'rasse', 'pruefung', f.data->'pruefung', 'fach', f.data->'fach', 'soll', f.data->'soll',
             'ts', f.data->'ts', 'ende', f.data->'ende', 'weg', f.data->'weg', 'marken', f.data->'marken', 'wetter', f.data->'wetter')
         end
  from public.faehrten f
  join public.mitglieder m on m.user_id = f.user_id
  where m.revier = (select public.mein_revier())
    and f.user_id <> (select auth.uid())
    and not f.deleted
    and f.data->>'kind' is distinct from 'uebung'
    and case when f.data ? 'von'
      then f.data->'von'->>'user' = (select auth.uid())::text and jsonb_typeof(f.data->'nach'->'weg') = 'array'
      else jsonb_typeof(f.data->'weg') = 'array' and jsonb_typeof(f.data->'marken') = 'array' and jsonb_typeof(f.data->'ende') = 'number'
    end
  order by f.updated_at desc
$$;
revoke all on function public.faehrten_im_revier() from public, anon;
grant execute on function public.faehrten_im_revier() to authenticated;
