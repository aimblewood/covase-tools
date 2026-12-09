-- phase-account-colour.sql  (Simon, 9 Dec 2026)
-- A colour per account, used to colour-code clients on the unified calendar and
-- the command centre. Hex string like '#03d3c6'; NULL = automatic (the platform
-- picks a steady colour from its palette by account, nothing is stored).
-- Additive and idempotent. Covered by the existing members-only RLS policy on
-- covase_accounts; no new grants or policies needed.

ALTER TABLE public.covase_accounts ADD COLUMN IF NOT EXISTS colour text;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname='covase_accounts_colour_hex') THEN
    ALTER TABLE public.covase_accounts
      ADD CONSTRAINT covase_accounts_colour_hex
      CHECK (colour IS NULL OR colour ~ '^#[0-9a-fA-F]{6}$');
  END IF;
END $$;

COMMENT ON COLUMN public.covase_accounts.colour IS 'Client colour on the calendar / command centre (#rrggbb). NULL = automatic.';

-- Rollback:
-- ALTER TABLE public.covase_accounts DROP CONSTRAINT IF EXISTS covase_accounts_colour_hex;
-- ALTER TABLE public.covase_accounts DROP COLUMN IF EXISTS colour;
