-- phase-mfa-customise.sql — per-user two-step sign-in + "Customise look" switch (Simon, 3 Dec 2026)
-- Applied by Claude 3 Dec 2026 via the Supabase connector.
--
-- covase_profiles.mfa_required: when true, this login only reaches data with a
--   two-step (aal2) session — an authenticator-app code on top of the password.
--   Enforced in the database: the three membership functions every policy and
--   client function goes through now also check the token's assurance level.
--   Profiles stay readable at aal1 (own row only), so the app can see the flag and
--   walk the person through setting up or entering their code.
-- covase_profiles.can_customise: may change the shared look (sidebar, fonts,
--   edit mode, card designs, dashboard widgets). Admins always can. Not implied by
--   "Everything" — Simon wants it for himself only, for now.

alter table public.covase_profiles add column if not exists mfa_required boolean not null default false;
alter table public.covase_profiles add column if not exists can_customise boolean not null default false;

create or replace function public.covase_mfa_ok(req boolean) returns boolean
language sql stable as $$ select not coalesce(req,false) or coalesce(auth.jwt()->>'aal','aal1') = 'aal2' $$;

create or replace function public.covase_is_member() returns boolean
language sql stable security definer set search_path to 'public' as
$$ SELECT EXISTS (SELECT 1 FROM covase_profiles WHERE user_id = auth.uid() AND active AND role IN ('admin','user') AND covase_mfa_ok(mfa_required)) $$;

create or replace function public.covase_is_admin() returns boolean
language sql stable security definer set search_path to 'public' as
$$ SELECT EXISTS (SELECT 1 FROM covase_profiles WHERE user_id = auth.uid() AND active AND role = 'admin' AND covase_mfa_ok(mfa_required)) $$;

create or replace function public.covase_client_account() returns text
language sql stable security definer set search_path to 'public' as
$$ SELECT account_id FROM covase_profiles WHERE user_id = auth.uid() AND active AND role = 'client' AND covase_mfa_ok(mfa_required) $$;

-- Rollback:
-- create or replace function public.covase_is_member() returns boolean language sql stable security definer set search_path to 'public' as
--   $$ SELECT EXISTS (SELECT 1 FROM covase_profiles WHERE user_id = auth.uid() AND active AND role IN ('admin','user')) $$;
-- create or replace function public.covase_is_admin() returns boolean language sql stable security definer set search_path to 'public' as
--   $$ SELECT EXISTS (SELECT 1 FROM covase_profiles WHERE user_id = auth.uid() AND active AND role = 'admin') $$;
-- create or replace function public.covase_client_account() returns text language sql stable security definer set search_path to 'public' as
--   $$ SELECT account_id FROM covase_profiles WHERE user_id = auth.uid() AND active AND role = 'client' $$;
-- drop function if exists public.covase_mfa_ok(boolean);
-- alter table public.covase_profiles drop column if exists mfa_required, drop column if exists can_customise;
