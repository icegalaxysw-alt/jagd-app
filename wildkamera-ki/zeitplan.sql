-- Startet die GitHub-Action "Wildart erkennen" stuendlich von Supabase aus, weil der
-- GitHub-Zeitplan Laeufe auslaesst. Der GitHub-Zeitplan bleibt als Reserve.
--
-- Braucht im Supabase-Vault einen Eintrag "github_jagd_app_token": ein fine-grained Token,
-- nur fuer dieses Repo, nur Recht "Actions: Read and write". Das Token gehoert NICHT in diese Datei.
-- Ohne den Eintrag macht der Zeitplan nichts.
--
-- Pruefen:   select status_code, content, error_msg, created from net._http_response order by created desc limit 5;
-- Abschalten: select cron.unschedule('wildkamera-abruf');

create extension if not exists pg_cron;
create extension if not exists pg_net;

select cron.schedule('wildkamera-abruf', '43 * * * *', $job$
  select net.http_post(
    url := 'https://api.github.com/repos/icegalaxysw-alt/jagd-app/actions/workflows/wildart-erkennung.yml/dispatches',
    headers := jsonb_build_object(
      'Authorization', 'Bearer ' || decrypted_secret,
      'Accept', 'application/vnd.github+json',
      'Content-Type', 'application/json',
      'User-Agent', 'supabase-zeitplan'
    ),
    body := '{"ref":"main"}'::jsonb
  )
  from vault.decrypted_secrets
  where name = 'github_jagd_app_token';
$job$);
