-- phase-gocardless-schedule.sql — Direct Debit invoices checked on their own (Simon, 21 Dec 2026)
--
-- Until now Orbis only asked GoCardless about open collections while someone had the invoice
-- screens open. This adds a database job that calls Edge Function `gocardless` {action:'sync'}
-- four times a day (07:10, 10:10, 13:10, 16:10 UTC, Monday to Friday), with nobody signed in.
--
-- How the function knows the call is ours: the job sends a random key in header `x-cron-key`;
-- the function compares its SHA-256 with covase_job_keys.key_hash (name 'gocardless-sync').
-- The key itself exists only inside the job's own command (schema cron, not readable through
-- the API). The table can be read by the service key only: RLS on, no policies, no grants.
-- That path can do nothing but `sync`.
--
-- Idempotent: running it again makes a new key and replaces the job.
-- Rollback:
--   select cron.unschedule('gocardless-sync');
--   drop table if exists public.covase_job_keys;

create extension if not exists pg_cron;
create extension if not exists pg_net;

create table if not exists public.covase_job_keys (
  name text primary key,
  key_hash text not null,
  created_at timestamptz not null default now()
);
alter table public.covase_job_keys enable row level security;
revoke all on public.covase_job_keys from anon, authenticated;

do $$
declare
  k text := encode(extensions.gen_random_bytes(32), 'hex');
  anon text := '<the project''s public anon key, as in js/00-auth.js>';
begin
  insert into public.covase_job_keys (name, key_hash)
  values ('gocardless-sync', encode(extensions.digest(k, 'sha256'), 'hex'))
  on conflict (name) do update set key_hash = excluded.key_hash, created_at = now();
  perform cron.unschedule(jobid) from cron.job where jobname = 'gocardless-sync';
  perform cron.schedule('gocardless-sync', '10 7,10,13,16 * * 1-5', format(
    $job$select net.http_post(url := 'https://nlvlyfdsvgrdlcqksafb.supabase.co/functions/v1/gocardless', headers := jsonb_build_object('Content-Type','application/json','apikey',%L,'Authorization','Bearer ' || %L,'x-cron-key',%L), body := '{"action":"sync"}'::jsonb, timeout_milliseconds := 60000)$job$,
    anon, anon, k));
end $$;
