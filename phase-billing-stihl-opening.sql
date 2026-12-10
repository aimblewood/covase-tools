-- phase-billing-stihl-opening.sql — Andreas Stihl short-hire opening position
-- Applied by Claude 10 Dec 2026 (Simon: "why isnt andrew achesons hire showing
-- as ready to bill? its an active hire and the last invoice went on 11/9 (9147)").
--
-- Ready to bill only offers days from billing_settings.start_date (1 Dec 2026)
-- unless the client has its own bill_from, on the assumption that everything
-- before was billed by hand. For Stihl that is not so: the hand-raised invoices
-- run in 28-day blocks and stop well before 1 Dec.
--
-- From the filed invoices (SharePoint, Documents from Server / Invoices):
--   CVB-0025 Andrew Acheson MH24XDX: 9078 (1 Sep), 9110 (7 Oct), 9147 (9 Nov).
--     9147 = "28/09/2026 - 26/10/26 (28 days @ £33.80)". 28 days from 28 Sep
--     are up on 26 Oct, which was not charged (same reading as the Woodland
--     Trust cars), so invoiced to 25 Oct and the next day to bill is 26 Oct.
--   CVB-0128 Simon Hewitt KV76TTO: 9113 (9 Oct) and 9148 (9 Nov) =
--     "9/10/2026 - 3/11/2026 (25 days @ £33.80)". The hire ended 3 Nov, so it
--     is fully billed: invoiced to its end date, nothing more to offer.
--   CVB-0016 Alan Rigney (Irish car, Drivalia): no Covase invoice found.
--     Deliberately left alone — Simon to say how it is billed. With the
--     bill_from below it is offered from 26 Oct until he does.

UPDATE public.covase_hires SET invoiced_to = '2026-10-25'
 WHERE job_ref = 'CVB-0025' AND client_account_id = 'acc-s001' AND invoiced_to IS NULL;

UPDATE public.covase_hires SET invoiced_to = '2026-11-03'
 WHERE job_ref = 'CVB-0128' AND client_account_id = 'acc-s001' AND invoiced_to IS NULL;

UPDATE public.covase_accounts
   SET billing = COALESCE(billing, '{}'::jsonb) || '{"bill_from":"2026-10-26"}'::jsonb
 WHERE id = 'acc-s001';

-- Rollback:
-- UPDATE public.covase_hires SET invoiced_to = NULL
--  WHERE job_ref IN ('CVB-0025','CVB-0128') AND client_account_id = 'acc-s001';
-- UPDATE public.covase_accounts SET billing = billing - 'bill_from' WHERE id = 'acc-s001';
