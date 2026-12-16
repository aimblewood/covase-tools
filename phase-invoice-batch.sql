-- phase-invoice-batch.sql — per-person switch for "Batch PDF" on the Invoices screen (Simon, 16 Dec 2026)
-- Applied by Claude 16 Dec 2026 via the Supabase connector.
--
-- covase_profiles.can_batch_pdf: this login gets the Batch PDF button on the
--   Invoices screen (one PDF of a range of invoice numbers). Ticked per person in
--   Users, admins included — it is not implied by the admin role or by "Everything".
--   Only admins can update profiles (covase_profiles_admin_update), so nobody can
--   tick it for themselves.
-- The "where the last batch stopped" memory is shared, in covase_config key
--   'invoice_batch_pdf' {last:{from,to,count,by,at}, history:[…up to 10]} — no SQL needed.

alter table public.covase_profiles add column if not exists can_batch_pdf boolean not null default false;

-- Check (read-only): select count(*) from information_schema.columns where table_name='covase_profiles' and column_name='can_batch_pdf';  -- 1
-- Rollback:
-- alter table public.covase_profiles drop column if exists can_batch_pdf;
-- delete from public.covase_config where key='invoice_batch_pdf';
