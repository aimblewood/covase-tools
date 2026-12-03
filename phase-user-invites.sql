-- phase-user-invites.sql — new people choose their own password (Simon, 3 Dec 2026)
-- Applied by Claude 3 Dec 2026 via the Supabase connector.
--
-- covase_auth_tokens: one-off links for "set your password" (invite, 7 days)
-- and "reset your password" (forgot / admin-sent, 1 hour). Only a SHA-256 hash of
-- the token is stored, so a database read never gives a usable link. RLS on with
-- NO policies and no grants for anon/authenticated: only the n8n User Admin
-- workflow (service key) can read or write it.
--
-- covase_profiles.password_set_at: NULL = invited, hasn't chosen a password yet.

create table if not exists public.covase_auth_tokens (
  token_hash  text primary key,
  user_id     uuid not null,
  purpose     text not null check (purpose in ('invite','reset')),
  created_at  timestamptz not null default now(),
  expires_at  timestamptz not null,
  used_at     timestamptz
);
create index if not exists covase_auth_tokens_user on public.covase_auth_tokens(user_id);
alter table public.covase_auth_tokens enable row level security;
revoke all on public.covase_auth_tokens from anon, authenticated;

alter table public.covase_profiles add column if not exists password_set_at timestamptz;
-- Everyone who exists today already has a password.
update public.covase_profiles set password_set_at = coalesce(created_at, now()) where password_set_at is null;

-- Rollback:
-- drop table if exists public.covase_auth_tokens;
-- alter table public.covase_profiles drop column if exists password_set_at;
