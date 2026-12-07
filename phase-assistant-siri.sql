-- phase-assistant-siri.sql — Ask ORBIS stage 2: Siri. 7 Dec 2026.
-- Personal Siri keys: a long random key made in the Ask panel, shown once; only its
-- SHA-256 is stored. The ask-orbis Edge Function accepts it in the X-Siri-Key header,
-- checks the owner is still an active admin/user, and answers read-only.
-- Each person sees/creates/cancels only their own keys. Idempotent.
-- Rollback: DROP TABLE IF EXISTS covase_siri_keys; ALTER TABLE covase_assistant_log DROP COLUMN IF EXISTS channel;

CREATE TABLE IF NOT EXISTS covase_siri_keys (
  id           BIGSERIAL PRIMARY KEY,
  user_id      UUID NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
  key_hash     TEXT NOT NULL UNIQUE,
  label        TEXT,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
  last_used_at TIMESTAMPTZ,
  revoked_at   TIMESTAMPTZ
);
ALTER TABLE covase_siri_keys ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON covase_siri_keys FROM anon;
GRANT SELECT, INSERT, UPDATE ON covase_siri_keys TO authenticated;
GRANT USAGE, SELECT ON SEQUENCE covase_siri_keys_id_seq TO authenticated;
DROP POLICY IF EXISTS covase_siri_keys_own ON covase_siri_keys;
CREATE POLICY covase_siri_keys_own ON covase_siri_keys FOR ALL TO authenticated
  USING (user_id = auth.uid() AND covase_is_member())
  WITH CHECK (user_id = auth.uid() AND covase_is_member());

ALTER TABLE covase_assistant_log ADD COLUMN IF NOT EXISTS channel TEXT; -- 'web' | 'siri'
