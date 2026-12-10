-- phase-hire-billed-direct.sql — a booking Covase watches but does not bill
-- Applied by Claude 10 Dec 2026 (Simon, about Alan Rigney's Irish hire: "the
-- hire ... isnt being billed - we arent getting charged for it. it was
-- organised through a third party who are billing Stihl direct. I just need
-- eyes on it. Should we have some kind of flag (or use an existing field)").
--
-- Uses the existing billing_status column with one more value, 'direct' =
-- "Not billed by us": the supplier / third party bills the client direct, so
-- the booking is never offered in Ready to bill and its rates are left out of
-- cost, charge and profit figures. It still shows on the board, calendar and
-- command centre like any other hire.

ALTER TABLE public.covase_hires DROP CONSTRAINT IF EXISTS covase_hires_billing_status_check;
ALTER TABLE public.covase_hires ADD CONSTRAINT covase_hires_billing_status_check
  CHECK (billing_status = ANY (ARRAY['pending','invoiced-in','recharged','paid','direct']));

UPDATE public.covase_hires SET billing_status = 'direct'
 WHERE job_ref = 'CVB-0016' AND client_account_id = 'acc-s001' AND billing_status = 'pending';

-- Rollback (move any 'direct' rows back first, or the old check will refuse):
-- UPDATE public.covase_hires SET billing_status = 'pending' WHERE billing_status = 'direct';
-- ALTER TABLE public.covase_hires DROP CONSTRAINT covase_hires_billing_status_check;
-- ALTER TABLE public.covase_hires ADD CONSTRAINT covase_hires_billing_status_check
--   CHECK (billing_status = ANY (ARRAY['pending','invoiced-in','recharged','paid']));
