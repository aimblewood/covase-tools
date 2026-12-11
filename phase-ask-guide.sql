-- phase-ask-guide.sql — the Ask assistant's how-to guide (11 Dec 2026)
--
-- One row per guide topic (one screen, or one part of a screen). The words come from
-- supabase/functions/ask-orbis/guide.md and are loaded with
--     python3 tools/build-ask-guide.py --sql [topic-id ...]
-- (run the output through the Supabase tools; compare `--hashes` with the query at the bottom).
--
-- Closed to the browser on purpose: RLS is on with NO policies and no grants, so only the
-- service role reads it. The ask-orbis function reads it with the service key and hands a
-- login only the topics for screens that login can open (needs = sidebar keys, any one is
-- enough; 'everyone', 'admin', 'settings', 'customise' are special). Nothing else uses it.
-- Additive and idempotent.

CREATE TABLE IF NOT EXISTS covase_help_topics (
  id         text PRIMARY KEY CHECK (id ~ '^[a-z0-9-]{2,40}$'),
  title      text NOT NULL,
  needs      text[] NOT NULL DEFAULT '{}',
  views      text[] NOT NULL DEFAULT '{}',
  about      text NOT NULL,
  body       text NOT NULL,
  sort       integer NOT NULL DEFAULT 0,
  updated_at timestamptz NOT NULL DEFAULT now()
);
COMMENT ON TABLE covase_help_topics IS 'How-to guide read by the Ask assistant (ask-orbis). Source: supabase/functions/ask-orbis/guide.md. Service role only.';

ALTER TABLE covase_help_topics ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON covase_help_topics FROM anon, authenticated;

-- Check what is loaded against `python3 tools/build-ask-guide.py --hashes`:
--   SELECT id, md5(body), length(body) FROM covase_help_topics ORDER BY sort;

-- Rollback:
--   DROP TABLE IF EXISTS covase_help_topics;
