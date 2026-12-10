-- ═══════════════════════════════════════════════════════════════════════════
-- phase-licence-billing.sql — register of driving-licence checks for recharging
-- Simon, 10 Dec 2026.  Applied by Claude 10 Dec 2026.
--
-- Drivetech charges Covase per check and sends a spreadsheet ("… - LC.xlsx")
-- with every invoice: one row per check.  A fleet driver's yearly check is
-- inside Covase's management fee; nominee checks, ad hoc staff and extra checks
-- on fleet drivers are recharged to the client at a flat price.
--
--   covase_licence_billing  one row per check, as Drivetech lists it.  Whether a
--                           check is charged is WORKED OUT on screen from the
--                           rows (nominee / person type / time since the last
--                           covered check); only a hand override is stored here
--                           (decision).  Whether it HAS been charged is read from
--                           the invoice lines (line_type 'licence_check',
--                           meta.checks = [ids]), never stored on the check.
--   covase_licence_people   who is a fleet driver and who is ad hoc, keyed by
--                           the supplier's own id for the person ('dt:<User ID>').
--
-- Also: covase_accounts.billing gains "licence_po"; covase_config
-- billing_settings gains licence_price / licence_from / licence_months (all
-- JSON, no schema change).
--
-- Idempotent.  Rollback at the bottom.
-- ═══════════════════════════════════════════════════════════════════════════

CREATE TABLE IF NOT EXISTS public.covase_licence_billing (
  id               text PRIMARY KEY,                       -- lcb-… (made by the browser)
  source           text NOT NULL DEFAULT 'drivetech' CHECK (source IN ('drivetech','dvla','manual')),
  source_ref       text NOT NULL,                          -- the supplier's id for the check (Drivetech: the GUID at the end of "Item")
  account_id       text REFERENCES public.covase_accounts(id) ON DELETE SET NULL,
  company_name     text,                                   -- as the supplier wrote it
  supplier_invoice text,                                   -- Drivetech invoice number the check was charged on
  checked_on       date NOT NULL,
  checked_time     text,                                   -- HH:MM, as listed
  person_key       text NOT NULL,                          -- 'dt:<Drivetech User ID>'
  person_name      text NOT NULL,                          -- tidied, first names then surname
  staff_code       text,
  nominee          text,                                   -- NULL = the person's own licence
  dt_group         text,
  location         text,
  charge_type      text,                                   -- Normal / DVA
  cost             numeric(10,2),                          -- what the supplier charged Covase, if known
  decision         text CHECK (decision IN ('charge','covered')),  -- hand override; NULL = follow the rules
  decided_by       text,
  decided_at       timestamptz,
  raw              jsonb,                                  -- the spreadsheet row as it came
  created_at       timestamptz NOT NULL DEFAULT now(),
  created_by       text,
  deleted_at       timestamptz,
  CONSTRAINT covase_licence_billing_source_uq UNIQUE (source, source_ref)
);
CREATE INDEX IF NOT EXISTS covase_licence_billing_account_idx ON public.covase_licence_billing (account_id, checked_on);
CREATE INDEX IF NOT EXISTS covase_licence_billing_person_idx  ON public.covase_licence_billing (person_key, checked_on);

CREATE TABLE IF NOT EXISTS public.covase_licence_people (
  person_key  text PRIMARY KEY,                            -- 'dt:<Drivetech User ID>'
  account_id  text REFERENCES public.covase_accounts(id) ON DELETE SET NULL,
  name        text,
  kind        text NOT NULL CHECK (kind IN ('fleet','adhoc')),
  set_by      text,
  set_at      timestamptz NOT NULL DEFAULT now()
);

COMMENT ON TABLE public.covase_licence_billing IS 'One row per driving-licence check a supplier charged Covase for. Charge or covered is worked out on screen; decision is only a hand override. Billed = on a live invoice line (line_type licence_check, meta.checks).';
COMMENT ON TABLE public.covase_licence_people  IS 'Fleet driver or ad hoc, per person as the licence-check supplier knows them.';
COMMENT ON COLUMN public.covase_accounts.billing IS 'How this account is invoiced: {invoice_name, invoice_address, invoice_email, po_number, licence_po, hire_mode: monthly|per_hire, summary_sheet, bill_from}.';

ALTER TABLE public.covase_licence_billing ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.covase_licence_people  ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.covase_licence_billing, public.covase_licence_people FROM anon;
GRANT SELECT, INSERT, UPDATE ON public.covase_licence_billing TO authenticated;   -- no DELETE: a wrong row is stamped deleted_at
REVOKE DELETE, TRUNCATE ON public.covase_licence_billing FROM authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.covase_licence_people TO authenticated;

DROP POLICY IF EXISTS covase_licence_billing_members ON public.covase_licence_billing;
CREATE POLICY covase_licence_billing_members ON public.covase_licence_billing
  FOR ALL TO authenticated USING (public.covase_is_member()) WITH CHECK (public.covase_is_member());
DROP POLICY IF EXISTS covase_licence_people_members ON public.covase_licence_people;
CREATE POLICY covase_licence_people_members ON public.covase_licence_people
  FOR ALL TO authenticated USING (public.covase_is_member()) WITH CHECK (public.covase_is_member());

-- ── Rollback ────────────────────────────────────────────────────────────────
-- Draft invoices made from the register keep their lines (they are ordinary
-- invoice lines); only the register and the tags go.
--   DROP TABLE IF EXISTS public.covase_licence_people;
--   DROP TABLE IF EXISTS public.covase_licence_billing;
