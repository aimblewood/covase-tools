-- phase-billing.sql
-- Billing started over (Simon, 9 Dec 2026): every invoice Covase raises is made,
-- numbered, kept and tracked here, replacing the Word template + invoice list
-- spreadsheet. The old "outgoing" rows in covase_invoices were never used (0 rows);
-- covase_invoices carries on as the SUPPLIER (incoming) invoice log only.
--
--   covase_sales_invoices       one row per invoice or credit note Covase raises
--   covase_sales_invoice_lines  its lines; each can point at the hire / movement /
--                               supplier invoice it bills, which is how the system
--                               knows what has and has not been invoiced yet
--   covase_billing_counter      the one invoice-number sequence (credit notes share it,
--                               as in the old list: "CR 8510")
--
-- Numbering rules, enforced here and not only in the browser:
--   * a draft has no number; the number is given when it is ISSUED, by
--     covase_sales_invoice_issue(), from a locked counter (no gaps, no duplicates)
--   * once it has a number it keeps it for good; it cannot be deleted, only voided
--   * an issued invoice's contents are locked; "reopen" puts it back to draft
--     (same number) so a mistake can be corrected before or after sending
--   * totals are worked out again in the database at issue (VAT = 20% of the
--     VAT-able net, rounded once per invoice, as on the Word invoices)
--
-- Also adds:
--   covase_hires.invoiced_to       hire charges up to and including this date were
--                                  invoiced before billing moved into ORBIS
--   covase_accounts.billing        how this client is invoiced (invoice address, PO,
--                                  monthly consolidated or one invoice per hire, ...)
--   covase_invoices.source / document_id / read_data / supplier_account_id
--                                  supplier invoices added by hand (upload + read)
--
-- Members-only like every other table (covase_is_member()). Idempotent.
-- Rollback at the bottom.

-- ── 1. Tables ───────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.covase_sales_invoices (
  id               text PRIMARY KEY DEFAULT ('sin-' || gen_random_uuid()::text),
  kind             text NOT NULL DEFAULT 'invoice' CHECK (kind IN ('invoice','credit')),
  status           text NOT NULL DEFAULT 'draft'   CHECK (status IN ('draft','issued','sent','paid','void')),
  invoice_number   integer UNIQUE,
  account_id       text REFERENCES public.covase_accounts(id) ON DELETE SET NULL,
  bill_to_name     text,
  bill_to_address  text,
  bill_to_email    text,
  customer         text,          -- end customer when the invoice goes to someone else (e.g. Lex commission for a client's car)
  title            text,          -- short description for the register (the old list's "Description")
  invoice_date     date,
  due_date         date,
  payment_terms    text,
  payment_method   text NOT NULL DEFAULT 'bacs' CHECK (payment_method IN ('bacs','direct_debit')),
  po_number        text,
  prepared_by      text,
  footer_note      text,          -- printed under the lines
  internal_notes   text,          -- never printed
  net              numeric(12,2) NOT NULL DEFAULT 0,
  vat              numeric(12,2) NOT NULL DEFAULT 0,
  total            numeric(12,2) NOT NULL DEFAULT 0,
  source           text NOT NULL DEFAULT 'manual',   -- manual | supplier_invoice | hires | movements | credit
  source_ref       jsonb,
  credit_of        text REFERENCES public.covase_sales_invoices(id) ON DELETE SET NULL,
  pdf_document_id  text,          -- covase_documents.id of the PDF as issued
  issued_at        timestamptz,
  issued_by        text,
  sent_at          timestamptz,
  sent_to          text,
  sent_by          text,
  paid_at          date,
  paid_note        text,
  void_at          timestamptz,
  void_reason      text,
  external_refs    jsonb,         -- later: GoCardless payment id, accounting system id
  created_by       text,
  created_at       timestamptz NOT NULL DEFAULT now(),
  updated_at       timestamptz NOT NULL DEFAULT now()
);
COMMENT ON TABLE public.covase_sales_invoices IS 'Invoices and credit notes Covase raises. Number is given at issue by covase_sales_invoice_issue().';

CREATE TABLE IF NOT EXISTS public.covase_sales_invoice_lines (
  id                  text PRIMARY KEY DEFAULT ('sil-' || gen_random_uuid()::text),
  invoice_id          text NOT NULL REFERENCES public.covase_sales_invoices(id) ON DELETE CASCADE,
  position            integer NOT NULL DEFAULT 0,
  description         text NOT NULL DEFAULT '',
  amount              numeric(12,2) NOT NULL DEFAULT 0,      -- net
  vat_code            text NOT NULL DEFAULT 'standard' CHECK (vat_code IN ('standard','outside')),
  vat_rate            numeric(5,2) NOT NULL DEFAULT 20,
  line_type           text NOT NULL DEFAULT 'manual',        -- manual | hire | hire_supp | movement | movement_supp | movement_fuel | rebill
  hire_id             text REFERENCES public.covase_hires(id) ON DELETE SET NULL,
  movement_id         text REFERENCES public.covase_movements(id) ON DELETE SET NULL,
  supp_id             text,                                  -- id of the entry inside the job's supplementaries list
  period_from         date,
  period_to           date,                                  -- inclusive
  days                integer,
  day_rate            numeric(10,2),
  cost_amount         numeric(12,2),                         -- what it cost Covase; never printed
  purchase_invoice_id text REFERENCES public.covase_invoices(id) ON DELETE SET NULL,
  meta                jsonb,                                 -- reg, driver, charge type: feeds the summary sheet
  created_at          timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS covase_sales_invoice_lines_invoice ON public.covase_sales_invoice_lines(invoice_id);
CREATE INDEX IF NOT EXISTS covase_sales_invoice_lines_hire ON public.covase_sales_invoice_lines(hire_id) WHERE hire_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS covase_sales_invoice_lines_movement ON public.covase_sales_invoice_lines(movement_id) WHERE movement_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS covase_sales_invoice_lines_purchase ON public.covase_sales_invoice_lines(purchase_invoice_id) WHERE purchase_invoice_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS covase_sales_invoices_account ON public.covase_sales_invoices(account_id);

CREATE TABLE IF NOT EXISTS public.covase_billing_counter (
  id          integer PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  next_number integer NOT NULL,
  updated_at  timestamptz NOT NULL DEFAULT now(),
  updated_by  text
);
-- The list spreadsheet's last number on 8 Dec 2026 was 9168. This is only a
-- starting point: set the real one from Invoices → Settings on the day the
-- spreadsheet is retired.
INSERT INTO public.covase_billing_counter (id, next_number) VALUES (1, 9169) ON CONFLICT (id) DO NOTHING;

ALTER TABLE public.covase_hires    ADD COLUMN IF NOT EXISTS invoiced_to date;
ALTER TABLE public.covase_accounts ADD COLUMN IF NOT EXISTS billing jsonb;
ALTER TABLE public.covase_invoices ADD COLUMN IF NOT EXISTS source text;
ALTER TABLE public.covase_invoices ADD COLUMN IF NOT EXISTS document_id text;
ALTER TABLE public.covase_invoices ADD COLUMN IF NOT EXISTS read_data jsonb;
ALTER TABLE public.covase_invoices ADD COLUMN IF NOT EXISTS supplier_account_id text;
COMMENT ON COLUMN public.covase_hires.invoiced_to IS 'Hire charges up to and including this date were invoiced outside ORBIS (before billing moved in).';
COMMENT ON COLUMN public.covase_accounts.billing IS 'How this account is invoiced: {invoice_name, invoice_address, invoice_email, po_number, hire_mode: monthly|per_hire, summary_sheet, bill_from}.';

-- ── 2. Access ───────────────────────────────────────────────────────────────
ALTER TABLE public.covase_sales_invoices      ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.covase_sales_invoice_lines ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.covase_billing_counter     ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.covase_sales_invoices, public.covase_sales_invoice_lines, public.covase_billing_counter FROM anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.covase_sales_invoices, public.covase_sales_invoice_lines TO authenticated;
GRANT SELECT ON public.covase_billing_counter TO authenticated;   -- changed only through the functions below
REVOKE INSERT, UPDATE, DELETE, TRUNCATE ON public.covase_billing_counter FROM authenticated;  -- Supabase's default grants give these

DROP POLICY IF EXISTS covase_sales_invoices_members ON public.covase_sales_invoices;
CREATE POLICY covase_sales_invoices_members ON public.covase_sales_invoices
  FOR ALL TO authenticated USING (public.covase_is_member()) WITH CHECK (public.covase_is_member());
DROP POLICY IF EXISTS covase_sales_invoice_lines_members ON public.covase_sales_invoice_lines;
CREATE POLICY covase_sales_invoice_lines_members ON public.covase_sales_invoice_lines
  FOR ALL TO authenticated USING (public.covase_is_member()) WITH CHECK (public.covase_is_member());
DROP POLICY IF EXISTS covase_billing_counter_read ON public.covase_billing_counter;
CREATE POLICY covase_billing_counter_read ON public.covase_billing_counter
  FOR SELECT TO authenticated USING (public.covase_is_member());

-- ── 3. Guards ───────────────────────────────────────────────────────────────
-- The functions further down switch a transaction-local flag on while they work;
-- anything else (the browser's ordinary saves) has to obey these rules.
CREATE OR REPLACE FUNCTION public.covase_sales_invoice_guard() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE in_fn boolean := coalesce(current_setting('covase.billing_fn', true), '') = '1';
BEGIN
  IF TG_OP = 'DELETE' THEN
    IF NOT in_fn AND (OLD.status <> 'draft' OR OLD.invoice_number IS NOT NULL) THEN
      RAISE EXCEPTION 'An invoice that has a number cannot be deleted. Void it instead.';
    END IF;
    RETURN OLD;
  END IF;
  IF TG_OP = 'INSERT' THEN
    IF NOT in_fn AND (NEW.status <> 'draft' OR NEW.invoice_number IS NOT NULL) THEN
      RAISE EXCEPTION 'New invoices start as drafts without a number.';
    END IF;
    RETURN NEW;
  END IF;
  NEW.updated_at := now();
  IF in_fn THEN RETURN NEW; END IF;
  IF NEW.invoice_number IS DISTINCT FROM OLD.invoice_number THEN
    RAISE EXCEPTION 'Invoice numbers are given when an invoice is issued and cannot be changed.';
  END IF;
  IF NEW.status <> OLD.status AND (OLD.status = 'draft' OR NEW.status = 'draft' OR NEW.status = 'void' OR OLD.status = 'void') THEN
    RAISE EXCEPTION 'Use Issue, Reopen or Void to change this invoice''s status.';
  END IF;
  IF OLD.status <> 'draft' AND (
       NEW.kind IS DISTINCT FROM OLD.kind OR NEW.account_id IS DISTINCT FROM OLD.account_id
    OR NEW.bill_to_name IS DISTINCT FROM OLD.bill_to_name OR NEW.bill_to_address IS DISTINCT FROM OLD.bill_to_address
    OR NEW.invoice_date IS DISTINCT FROM OLD.invoice_date OR NEW.payment_terms IS DISTINCT FROM OLD.payment_terms
    OR NEW.payment_method IS DISTINCT FROM OLD.payment_method OR NEW.po_number IS DISTINCT FROM OLD.po_number
    OR NEW.prepared_by IS DISTINCT FROM OLD.prepared_by OR NEW.footer_note IS DISTINCT FROM OLD.footer_note
    OR NEW.net IS DISTINCT FROM OLD.net OR NEW.vat IS DISTINCT FROM OLD.vat OR NEW.total IS DISTINCT FROM OLD.total
    OR NEW.credit_of IS DISTINCT FROM OLD.credit_of) THEN
    RAISE EXCEPTION 'This invoice has been issued. Reopen it to change what it says.';
  END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS covase_sales_invoice_guard ON public.covase_sales_invoices;
CREATE TRIGGER covase_sales_invoice_guard BEFORE INSERT OR UPDATE OR DELETE ON public.covase_sales_invoices
  FOR EACH ROW EXECUTE FUNCTION public.covase_sales_invoice_guard();

CREATE OR REPLACE FUNCTION public.covase_sales_invoice_line_guard() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE st text; inv text;
BEGIN
  IF coalesce(current_setting('covase.billing_fn', true), '') = '1' THEN
    IF TG_OP = 'DELETE' THEN RETURN OLD; END IF; RETURN NEW;
  END IF;
  inv := CASE WHEN TG_OP = 'DELETE' THEN OLD.invoice_id ELSE NEW.invoice_id END;
  SELECT status INTO st FROM public.covase_sales_invoices WHERE id = inv;
  -- st is null while the invoice itself is being deleted (cascade): allowed.
  IF st IS NOT NULL AND st <> 'draft' THEN
    RAISE EXCEPTION 'This invoice has been issued. Reopen it to change its lines.';
  END IF;
  IF TG_OP = 'UPDATE' AND NEW.invoice_id IS DISTINCT FROM OLD.invoice_id THEN
    RAISE EXCEPTION 'A line cannot be moved to another invoice.';
  END IF;
  IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS covase_sales_invoice_line_guard ON public.covase_sales_invoice_lines;
CREATE TRIGGER covase_sales_invoice_line_guard BEFORE INSERT OR UPDATE OR DELETE ON public.covase_sales_invoice_lines
  FOR EACH ROW EXECUTE FUNCTION public.covase_sales_invoice_line_guard();

-- ── 4. Issue / reopen / void / set next number ──────────────────────────────
CREATE OR REPLACE FUNCTION public.covase_sales_invoice_issue(p_id text)
RETURNS public.covase_sales_invoices
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE inv public.covase_sales_invoices; n integer; v_net numeric(12,2); v_vat numeric(12,2); who text;
BEGIN
  IF NOT public.covase_is_member() THEN RAISE EXCEPTION 'Not allowed'; END IF;
  who := coalesce(auth.jwt()->>'email', 'unknown');
  SELECT * INTO inv FROM public.covase_sales_invoices WHERE id = p_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Invoice not found'; END IF;
  IF inv.status <> 'draft' THEN RAISE EXCEPTION 'Only a draft can be issued (this one is %).', inv.status; END IF;
  IF coalesce(btrim(inv.bill_to_name), '') = '' THEN RAISE EXCEPTION 'Say who the invoice is to before issuing it.'; END IF;
  IF NOT EXISTS (SELECT 1 FROM public.covase_sales_invoice_lines WHERE invoice_id = p_id) THEN
    RAISE EXCEPTION 'Add at least one line before issuing.';
  END IF;
  SELECT coalesce(sum(amount), 0) INTO v_net FROM public.covase_sales_invoice_lines WHERE invoice_id = p_id;
  SELECT coalesce(sum(round(s * r / 100, 2)), 0) INTO v_vat
    FROM (SELECT vat_rate AS r, sum(amount) AS s FROM public.covase_sales_invoice_lines
           WHERE invoice_id = p_id AND vat_code = 'standard' GROUP BY vat_rate) x;
  PERFORM set_config('covase.billing_fn', '1', true);
  n := inv.invoice_number;
  IF n IS NULL THEN
    SELECT next_number INTO n FROM public.covase_billing_counter WHERE id = 1 FOR UPDATE;
    IF EXISTS (SELECT 1 FROM public.covase_sales_invoices WHERE invoice_number = n) THEN
      SELECT max(invoice_number) + 1 INTO n FROM public.covase_sales_invoices;
    END IF;
    UPDATE public.covase_billing_counter SET next_number = n + 1, updated_at = now(), updated_by = who WHERE id = 1;
  END IF;
  UPDATE public.covase_sales_invoices
     SET invoice_number = n, status = 'issued',
         invoice_date = coalesce(invoice_date, (now() AT TIME ZONE 'Europe/London')::date),
         net = v_net, vat = v_vat, total = v_net + v_vat,
         issued_at = now(), issued_by = who
   WHERE id = p_id RETURNING * INTO inv;
  PERFORM set_config('covase.billing_fn', '', true);
  RETURN inv;
END $$;

CREATE OR REPLACE FUNCTION public.covase_sales_invoice_reopen(p_id text)
RETURNS public.covase_sales_invoices
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE inv public.covase_sales_invoices;
BEGIN
  IF NOT public.covase_is_member() THEN RAISE EXCEPTION 'Not allowed'; END IF;
  SELECT * INTO inv FROM public.covase_sales_invoices WHERE id = p_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Invoice not found'; END IF;
  IF inv.status NOT IN ('issued','sent') THEN RAISE EXCEPTION 'Only an issued or sent invoice can be reopened (this one is %).', inv.status; END IF;
  PERFORM set_config('covase.billing_fn', '1', true);
  UPDATE public.covase_sales_invoices SET status = 'draft', pdf_document_id = NULL WHERE id = p_id RETURNING * INTO inv;
  PERFORM set_config('covase.billing_fn', '', true);
  RETURN inv;
END $$;

CREATE OR REPLACE FUNCTION public.covase_sales_invoice_void(p_id text, p_reason text)
RETURNS public.covase_sales_invoices
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE inv public.covase_sales_invoices;
BEGIN
  IF NOT public.covase_is_member() THEN RAISE EXCEPTION 'Not allowed'; END IF;
  SELECT * INTO inv FROM public.covase_sales_invoices WHERE id = p_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Invoice not found'; END IF;
  IF inv.invoice_number IS NULL THEN RAISE EXCEPTION 'A draft without a number is simply deleted.'; END IF;
  IF inv.status = 'paid' THEN RAISE EXCEPTION 'A paid invoice cannot be voided. Raise a credit note instead.'; END IF;
  IF inv.status = 'void' THEN RETURN inv; END IF;
  PERFORM set_config('covase.billing_fn', '1', true);
  UPDATE public.covase_sales_invoices
     SET status = 'void', void_at = now(), void_reason = nullif(btrim(coalesce(p_reason, '')), '')
   WHERE id = p_id RETURNING * INTO inv;
  PERFORM set_config('covase.billing_fn', '', true);
  RETURN inv;
END $$;

CREATE OR REPLACE FUNCTION public.covase_billing_set_next_number(p_next integer)
RETURNS integer
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE hi integer;
BEGIN
  IF NOT public.covase_is_admin() THEN RAISE EXCEPTION 'Only an admin can change the next invoice number.'; END IF;
  IF p_next IS NULL OR p_next < 1 THEN RAISE EXCEPTION 'Not a valid number.'; END IF;
  SELECT coalesce(max(invoice_number), 0) INTO hi FROM public.covase_sales_invoices;
  IF p_next <= hi THEN RAISE EXCEPTION 'Number % has already been used here; the next number must be above it.', hi; END IF;
  UPDATE public.covase_billing_counter SET next_number = p_next, updated_at = now(), updated_by = coalesce(auth.jwt()->>'email', 'unknown') WHERE id = 1;
  RETURN p_next;
END $$;

REVOKE ALL ON FUNCTION public.covase_sales_invoice_issue(text), public.covase_sales_invoice_reopen(text),
  public.covase_sales_invoice_void(text, text), public.covase_billing_set_next_number(integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.covase_sales_invoice_issue(text), public.covase_sales_invoice_reopen(text),
  public.covase_sales_invoice_void(text, text), public.covase_billing_set_next_number(integer) TO authenticated;

-- ── 5. Live updates ─────────────────────────────────────────────────────────
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime') THEN
    IF NOT EXISTS (SELECT 1 FROM pg_publication_tables WHERE pubname = 'supabase_realtime' AND tablename = 'covase_sales_invoices') THEN
      ALTER PUBLICATION supabase_realtime ADD TABLE public.covase_sales_invoices;
    END IF;
  END IF;
END $$;

-- ── 6. Clear out the old, never-used invoicing records (Simon, 9 Dec 2026) ───
-- Four supplier invoices read by the old processor, none ever rebilled. A copy is
-- kept in covase_config so the delete can be undone.
INSERT INTO public.covase_config (key, value)
  SELECT 'retired_invoices_2026_12_09',
         jsonb_build_object('note', 'Rows removed from covase_invoices when billing was rebuilt (Simon, 9 Dec 2026). Restore with jsonb_populate_recordset.',
                            'rows', coalesce(jsonb_agg(to_jsonb(i)), '[]'::jsonb))
    FROM public.covase_invoices i
  ON CONFLICT (key) DO NOTHING;
UPDATE public.covase_hires SET incoming_invoice_id = NULL WHERE incoming_invoice_id IS NOT NULL;
UPDATE public.covase_hires SET outgoing_invoice_id = NULL WHERE outgoing_invoice_id IS NOT NULL;
DELETE FROM public.covase_invoices WHERE created_at < '2026-12-10';
--   Undo: INSERT INTO public.covase_invoices SELECT * FROM jsonb_populate_recordset(NULL::public.covase_invoices,
--           (SELECT value->'rows' FROM public.covase_config WHERE key = 'retired_invoices_2026_12_09'));

-- ── 7. Starting data (9 Dec 2026) ────────────────────────────────────────────
-- 7a. Every supplementary charge on a booking gets its own id, so an invoice
--     line can point at it and the charge is never offered twice.
UPDATE public.covase_hires h
   SET supplementaries = (
         SELECT jsonb_agg(CASE WHEN e ? 'id' THEN e
                               ELSE e || jsonb_build_object('id', 'sp-' || replace(gen_random_uuid()::text, '-', '')) END
                          ORDER BY ord)
           FROM jsonb_array_elements(h.supplementaries) WITH ORDINALITY AS t(e, ord))
 WHERE jsonb_typeof(h.supplementaries) = 'array'
   AND EXISTS (SELECT 1 FROM jsonb_array_elements(h.supplementaries) e WHERE NOT (e ? 'id'));

-- 7b. How each client is invoiced, taken from Covase's own recent invoices.
--     Only filled where nothing is set, so later edits in Billing set-up win.
UPDATE public.covase_accounts SET billing = jsonb_build_object(
         'invoice_name', 'The Woodland Trust',
         'invoice_address', E'Kempton Way\nGrantham\nLincolnshire\nNG31 6LL',
         'hire_mode', 'monthly', 'summary_sheet', true)
 WHERE id = 'acc-s006' AND billing IS NULL;
UPDATE public.covase_accounts SET billing = jsonb_build_object(
         'invoice_address', E'Cavendish House\nBourne End Business Park\nCores End Road\nBourne End\nBuckinghamshire\nSL8 5AS',
         'hire_mode', 'per_hire')
 WHERE id = 'acc-s004' AND billing IS NULL;
UPDATE public.covase_accounts SET billing = jsonb_build_object(
         'invoice_address', E'Purchase Ledger\nStihl House\nStanhope Road\nCamberley\nSurrey\nGU15 3YT',
         'hire_mode', 'per_hire')
 WHERE id = 'acc-s001' AND billing IS NULL;
-- Payment terms as printed on their invoices (every account had the default 28 days).
UPDATE public.covase_accounts SET payment_terms = '7 days'  WHERE id = 'acc-s004' AND payment_terms = '28 days';
UPDATE public.covase_accounts SET payment_terms = '30 days' WHERE id = 'acc-s001' AND payment_terms = '28 days';
--   Undo: UPDATE public.covase_accounts SET payment_terms = '28 days' WHERE id IN ('acc-s004','acc-s001');
--         UPDATE public.covase_accounts SET billing = NULL WHERE id IN ('acc-s006','acc-s004','acc-s001');

-- 7c. Short hires are billed here from 1 December 2026: November was invoiced
--     the old way (invoice 9149). Change it in Invoices → Billing set-up.
INSERT INTO public.covase_config (key, value)
  VALUES ('billing_settings', '{"start_date":"2026-12-01","count_end_day":true}'::jsonb)
  ON CONFLICT (key) DO NOTHING;

-- 7d. "Ready to bill" now covers movements too, so it moves from Short Hires to
--     the top of Billing in the shared sidebar layout.
UPDATE public.covase_config c
   SET value = jsonb_set(c.value, '{sections}', (
         SELECT jsonb_agg(CASE
                    WHEN sec->>'label' = 'Billing' THEN jsonb_set(sec, '{items}', '["hires-recharge"]'::jsonb || (sec->'items'))
                    WHEN sec->'items' ? 'hires-recharge' THEN jsonb_set(sec, '{items}', (sec->'items') - 'hires-recharge')
                    ELSE sec END ORDER BY ord)
           FROM jsonb_array_elements(c.value->'sections') WITH ORDINALITY AS t(sec, ord)))
 WHERE c.key = 'sidebar_layout'
   AND EXISTS (SELECT 1 FROM jsonb_array_elements(c.value->'sections') sec WHERE sec->>'label' = 'Billing' AND NOT (sec->'items' ? 'hires-recharge'));

-- Rollback (nothing else depends on these):
--   ALTER PUBLICATION supabase_realtime DROP TABLE public.covase_sales_invoices;
--   DROP FUNCTION IF EXISTS public.covase_sales_invoice_issue(text), public.covase_sales_invoice_reopen(text),
--     public.covase_sales_invoice_void(text, text), public.covase_billing_set_next_number(integer);
--   DROP TABLE IF EXISTS public.covase_sales_invoice_lines, public.covase_sales_invoices, public.covase_billing_counter;
--   DROP FUNCTION IF EXISTS public.covase_sales_invoice_guard(), public.covase_sales_invoice_line_guard();
--   ALTER TABLE public.covase_hires DROP COLUMN IF EXISTS invoiced_to;
--   ALTER TABLE public.covase_accounts DROP COLUMN IF EXISTS billing;
--   ALTER TABLE public.covase_invoices DROP COLUMN IF EXISTS source, DROP COLUMN IF EXISTS document_id,
--     DROP COLUMN IF EXISTS read_data, DROP COLUMN IF EXISTS supplier_account_id;
