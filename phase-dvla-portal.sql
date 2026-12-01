-- phase-dvla-portal.sql  (Simon, 25 Nov–1 Dec 2026; design: dvla-and-portal-design.md)
-- 1. DVLA licence checks through Alan's Orbis partner API (Edge Functions dvla-check / dvla-consent)
-- 2. Driver consent links (no login)
-- 3. Client portal: client role scoped to one account, reached only through SECURITY DEFINER functions
-- Additive except: covase_is_member() now excludes the new 'client' role (so clients get nothing from
-- the internal tables). Rollback at the bottom.

BEGIN;

-- ── Licence checks ──
CREATE TABLE IF NOT EXISTS covase_licence_checks (
  id                       BIGSERIAL PRIMARY KEY,
  request_uid              UUID NOT NULL UNIQUE DEFAULT gen_random_uuid(),
  case_id                  TEXT REFERENCES covase_onboarding_cases(id) ON DELETE SET NULL,
  person                   TEXT NOT NULL DEFAULT 'driver' CHECK (person IN ('driver','nominee')),
  first_names              TEXT,
  last_name                TEXT,
  email                    TEXT,
  date_of_birth            DATE,
  licence_number           TEXT,
  organisation_id          INTEGER,
  consent_given            BOOLEAN NOT NULL,
  consent_at               TIMESTAMPTZ NOT NULL,
  consent_method           TEXT NOT NULL CHECK (consent_method IN ('web_form','in_person','phone','paper')),
  consent_wording_version  TEXT NOT NULL,
  consent_reference        TEXT,
  consent_ip               TEXT,
  status                   TEXT NOT NULL DEFAULT 'pending'
                           CHECK (status IN ('pending','checked','not_checked','error')),
  http_status              INTEGER,
  error                    TEXT,
  error_message            TEXT,
  check_id                 BIGINT,
  checked_at               TIMESTAMPTZ,
  unit_price_pence         INTEGER,
  recharge_pence           INTEGER,
  summary                  JSONB,
  name_dob_match           BOOLEAN,
  match_note               TEXT,
  outcome                  TEXT CHECK (outcome IS NULL OR outcome IN ('passed','attention','refused')),
  outcome_note             TEXT,
  penalty_points           INTEGER,
  next_check_due           DATE,
  requested_by             TEXT,
  created_at               TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at               TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS covase_licence_checks_case_idx ON covase_licence_checks(case_id);
COMMENT ON TABLE covase_licence_checks IS
  'DVLA checks via the Orbis partner API. Row created (with request_uid) BEFORE calling Orbis; written only by Edge Functions (service role). Licence numbers never logged. summary = Orbis summary only (no full dvla_data).';

-- ── Driver consent links ──
CREATE TABLE IF NOT EXISTS covase_check_invites (
  token          TEXT PRIMARY KEY DEFAULT replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', ''),
  case_id        TEXT NOT NULL REFERENCES covase_onboarding_cases(id) ON DELETE CASCADE,
  person         TEXT NOT NULL DEFAULT 'driver' CHECK (person IN ('driver','nominee')),
  nominee_name   TEXT,
  nominee_email  TEXT,
  created_by     TEXT,
  created_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
  expires_at     TIMESTAMPTZ NOT NULL DEFAULT now() + interval '30 days',
  used_at        TIMESTAMPTZ,
  check_row      BIGINT REFERENCES covase_licence_checks(id) ON DELETE SET NULL
);
CREATE INDEX IF NOT EXISTS covase_check_invites_case_idx ON covase_check_invites(case_id);

-- ── Cases: where they came from ──
ALTER TABLE covase_onboarding_cases ADD COLUMN IF NOT EXISTS source TEXT;
ALTER TABLE covase_onboarding_cases ADD COLUMN IF NOT EXISTS submitted_by UUID;
ALTER TABLE covase_onboarding_cases ADD COLUMN IF NOT EXISTS submitted_by_email TEXT;
ALTER TABLE covase_onboarding_cases ADD COLUMN IF NOT EXISTS submitted_at TIMESTAMPTZ;

-- ── Client role ──
ALTER TABLE covase_profiles ADD COLUMN IF NOT EXISTS account_id TEXT REFERENCES covase_accounts(id) ON DELETE SET NULL;
ALTER TABLE covase_profiles DROP CONSTRAINT IF EXISTS covase_profiles_role_check;
ALTER TABLE covase_profiles ADD CONSTRAINT covase_profiles_role_check CHECK (role IN ('admin','user','client'));

CREATE OR REPLACE FUNCTION covase_is_member() RETURNS BOOLEAN
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS
$$ SELECT EXISTS (SELECT 1 FROM covase_profiles WHERE user_id = auth.uid() AND active AND role IN ('admin','user')) $$;
CREATE OR REPLACE FUNCTION covase_client_account() RETURNS TEXT
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS
$$ SELECT account_id FROM covase_profiles WHERE user_id = auth.uid() AND active AND role = 'client' $$;

-- Client: list their own drivers with client-friendly progress only.
CREATE OR REPLACE FUNCTION client_my_cases() RETURNS JSONB
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS
$$
  SELECT COALESCE(jsonb_agg(x ORDER BY x->>'start_date' NULLS LAST), '[]'::jsonb) FROM (
    SELECT jsonb_build_object(
      'ref', c.case_ref,
      'driver', trim(coalesce(c.first_name,'') || ' ' || coalesce(c.last_name,'')),
      'type', c.case_type, 'basis', c.basis, 'job_title', c.job_title,
      'start_date', c.start_date, 'requested_at', coalesce(c.submitted_at, c.created_at),
      'status', c.status,
      'licence', (SELECT CASE
          WHEN s.status = 'done' THEN 'passed'
          WHEN EXISTS (SELECT 1 FROM covase_licence_checks lc WHERE lc.case_id = c.id AND lc.person='driver' AND lc.outcome = 'attention') THEN 'attention'
          WHEN EXISTS (SELECT 1 FROM covase_check_invites ci WHERE ci.case_id = c.id AND ci.person='driver') THEN 'waiting_driver'
          ELSE 'not_started' END
        FROM covase_onboarding_steps s WHERE s.case_id = c.id AND s.step_key = 'licence'),
      'agreement', (SELECT s.status FROM covase_onboarding_steps s WHERE s.case_id = c.id AND s.step_key = 'agreement'),
      'vehicle', (SELECT s.status FROM covase_onboarding_steps s WHERE s.case_id = c.id AND s.step_key = 'vehicle'),
      'vehicle_route', c.vehicle_route,
      'delivery_date', (SELECT h.start_date FROM covase_hires h WHERE h.id = c.hire_id)
    ) AS x
    FROM covase_onboarding_cases c
    WHERE c.account_id = covase_client_account() AND c.status <> 'cancelled'
  ) q
$$;

-- Client: submit a new request. Opens a draft case for their own account only.
CREATE OR REPLACE FUNCTION client_submit_request(p JSONB) RETURNS JSONB
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS
$$
DECLARE acc TEXT := covase_client_account(); a covase_accounts%ROWTYPE; pol JSONB; r covase_onboarding_cases%ROWTYPE; em TEXT;
BEGIN
  IF acc IS NULL THEN RAISE EXCEPTION 'Not a client portal user'; END IF;
  IF coalesce(trim(p->>'first_name'),'') = '' OR coalesce(trim(p->>'last_name'),'') = '' OR coalesce(trim(p->>'email'),'') = ''
     OR coalesce(trim(p->>'mobile'),'') = '' OR coalesce(p->>'start_date','') = '' THEN
    RAISE EXCEPTION 'Please fill in first name, surname, email, mobile and start date';
  END IF;
  SELECT * INTO a FROM covase_accounts WHERE id = acc;
  SELECT x INTO pol FROM covase_config c, jsonb_array_elements(c.value) x WHERE c.key = 'onboarding_policies' AND x->>'account_id' = acc LIMIT 1;
  SELECT email INTO em FROM covase_profiles WHERE user_id = auth.uid();
  INSERT INTO covase_onboarding_cases (account_id, client_name, policy_key, case_type, basis, job_title, start_date,
      first_name, last_name, preferred_name, email, mobile, address_line1, address_line2, town, county, postcode,
      vehicle_route, vehicle_type, notes, source, submitted_by, submitted_by_email, submitted_at)
  VALUES (acc, a.company_name, pol->>'key',
      CASE WHEN p->>'case_type' IN ('new_starter','opt_in','returning') THEN p->>'case_type' ELSE 'new_starter' END,
      CASE WHEN p->>'basis' IN ('perm','fixed_term') THEN p->>'basis' END,
      nullif(trim(p->>'job_title'),''), (p->>'start_date')::date,
      trim(p->>'first_name'), trim(p->>'last_name'), nullif(trim(p->>'preferred_name'),''), lower(trim(p->>'email')), trim(p->>'mobile'),
      nullif(trim(p->>'address_line1'),''), nullif(trim(p->>'address_line2'),''), nullif(trim(p->>'town'),''), nullif(trim(p->>'county'),''), upper(nullif(trim(p->>'postcode'),'')),
      CASE WHEN (p->>'needs_temp_car')::boolean THEN 'short_hire' ELSE 'undecided' END,
      CASE WHEN p->>'vehicle_type' = 'lcv' THEN 'lcv' ELSE 'car' END,
      nullif(trim(p->>'notes'),''), 'client_portal', auth.uid(), em, now())
  RETURNING * INTO r;
  RETURN jsonb_build_object('id', r.id, 'ref', r.case_ref);
END $$;

REVOKE ALL ON FUNCTION client_my_cases(), client_submit_request(JSONB), covase_client_account() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION client_my_cases(), client_submit_request(JSONB), covase_client_account() TO authenticated;

-- ── RLS ──
ALTER TABLE covase_licence_checks ENABLE ROW LEVEL SECURITY;
ALTER TABLE covase_check_invites  ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON covase_licence_checks, covase_check_invites FROM anon;
GRANT SELECT ON covase_licence_checks TO authenticated;
GRANT SELECT, INSERT, UPDATE ON covase_check_invites TO authenticated;
DROP POLICY IF EXISTS covase_licence_checks_members ON covase_licence_checks;
CREATE POLICY covase_licence_checks_members ON covase_licence_checks FOR SELECT TO authenticated USING (covase_is_member());
DROP POLICY IF EXISTS covase_check_invites_members ON covase_check_invites;
CREATE POLICY covase_check_invites_members ON covase_check_invites FOR ALL TO authenticated USING (covase_is_member()) WITH CHECK (covase_is_member());
GRANT USAGE, SELECT ON SEQUENCE covase_licence_checks_id_seq TO authenticated;

DO $$ BEGIN
  BEGIN EXECUTE 'ALTER PUBLICATION supabase_realtime ADD TABLE covase_licence_checks'; EXCEPTION WHEN duplicate_object THEN NULL; END;
  BEGIN EXECUTE 'ALTER PUBLICATION supabase_realtime ADD TABLE covase_check_invites'; EXCEPTION WHEN duplicate_object THEN NULL; END;
END $$;

COMMIT;

-- Rollback:
-- DROP FUNCTION IF EXISTS client_submit_request(JSONB); DROP FUNCTION IF EXISTS client_my_cases(); DROP FUNCTION IF EXISTS covase_client_account();
-- CREATE OR REPLACE FUNCTION covase_is_member() RETURNS BOOLEAN LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS
--   $$ SELECT EXISTS (SELECT 1 FROM covase_profiles WHERE user_id = auth.uid() AND active) $$;
-- DROP TABLE IF EXISTS covase_check_invites; DROP TABLE IF EXISTS covase_licence_checks;
-- ALTER TABLE covase_profiles DROP COLUMN IF EXISTS account_id;  (and restore role check to admin/user)
