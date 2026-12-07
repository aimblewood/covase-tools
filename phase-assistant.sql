-- phase-assistant.sql — Ask ORBIS assistant, stage 1 (questions only). 7 Dec 2026.
-- One log table: every question, answer, tools used and token counts, so we can see
-- what people ask and where the assistant goes wrong (and improve its briefing).
-- Written by the ask-orbis Edge Function under the caller's own token; members only.
-- Idempotent. Rollback: DROP TABLE IF EXISTS covase_assistant_log;

CREATE TABLE IF NOT EXISTS covase_assistant_log (
  id                BIGSERIAL PRIMARY KEY,
  created_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
  user_id           UUID DEFAULT auth.uid(),
  user_email        TEXT,
  question          TEXT,
  answer            TEXT,
  tools             JSONB,
  view              TEXT,
  input_tokens      INT,
  output_tokens     INT,
  cache_read_tokens INT,
  model             TEXT,
  error             TEXT,
  rating            SMALLINT  -- 1 = helpful, -1 = wrong (thumbs in the chat panel)
);
CREATE INDEX IF NOT EXISTS covase_assistant_log_created ON covase_assistant_log (created_at DESC);

ALTER TABLE covase_assistant_log ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON covase_assistant_log FROM anon;
GRANT SELECT, INSERT, UPDATE ON covase_assistant_log TO authenticated;
GRANT USAGE, SELECT ON SEQUENCE covase_assistant_log_id_seq TO authenticated;
DROP POLICY IF EXISTS covase_assistant_log_members ON covase_assistant_log;
CREATE POLICY covase_assistant_log_members ON covase_assistant_log
  FOR ALL TO authenticated USING (covase_is_member()) WITH CHECK (covase_is_member());
