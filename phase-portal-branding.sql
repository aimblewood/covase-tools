-- phase-portal-branding.sql — client portal header shows the client's own logo (Simon, 1 Dec 2026).
-- Logo path lives on the client's onboarding policy as portal_logo (e.g. 'img/clients/woodland-trust.png', a file in the repo).
-- Clients can't read covase_accounts / covase_config directly, so this returns just their company name + logo.
CREATE OR REPLACE FUNCTION client_branding() RETURNS JSONB
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS
$$
  SELECT jsonb_build_object(
    'company', (SELECT a.company_name FROM covase_accounts a WHERE a.id = covase_client_account()),
    'logo', (SELECT x->>'portal_logo' FROM covase_config c, jsonb_array_elements(c.value) x
             WHERE c.key = 'onboarding_policies' AND x->>'account_id' = covase_client_account() LIMIT 1))
  WHERE covase_client_account() IS NOT NULL
$$;
REVOKE ALL ON FUNCTION client_branding() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION client_branding() TO authenticated;
-- Rollback: DROP FUNCTION IF EXISTS client_branding();
