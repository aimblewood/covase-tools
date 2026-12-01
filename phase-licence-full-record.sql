-- phase-licence-full-record.sql — keep the full DVLA record returned by Orbis (Simon, 1 Dec 2026: "keep the lot").
-- Members can read it (same table policy as the rest of covase_licence_checks); the client portal never sees it.
ALTER TABLE covase_licence_checks ADD COLUMN IF NOT EXISTS dvla_data JSONB;
COMMENT ON COLUMN covase_licence_checks.dvla_data IS 'Full dvla_data object from the Orbis response (licence, entitlements, endorsements, token/photocard details). Stored from 1 Dec 2026; earlier checks have only summary.';
-- Rollback: ALTER TABLE covase_licence_checks DROP COLUMN IF EXISTS dvla_data;
