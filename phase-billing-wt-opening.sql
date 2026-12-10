-- phase-billing-wt-opening.sql — Woodland Trust short-hire opening position
-- Applied by Claude 9 Dec 2026 (Simon: "bill from the last 'to' date on that
-- invoice ... to the month end").
--
-- phase-billing.sql §7c assumed invoice 9149 covered November. It did not: it
-- was raised 10 Nov 2026 and each car on it stops at its own date (19 Oct to
-- 11 Nov), following the supplier's invoices. So the first invoice from the
-- system has to pick each car up the day after its own "To" date on 9149.
--
-- 1. Each hire on 9149 gets "already invoiced to" = its To date on the 9149
--    summary sheet. Provisional, awaiting Simon:
--      CVB-0020 / 0030 / 0031 (Jones, Endall, Johnson): sheet says 21 Sep to
--        19 Oct = 28 days, which is 29 counting both ends. If Fourways did not
--        charge 19 Oct, these become 2026-10-18.
--      CVB-0136 (Reed-Beale): 9149 shows SA74NFC from 8 Oct, the booking has
--        ML26VCJ from 9 Oct. Date kept at 31 Oct either way.
UPDATE public.covase_hires h SET invoiced_to = v.d::date
  FROM (VALUES ('CVB-0006','2026-11-09'),('CVB-0028','2026-10-23'),('CVB-0138','2026-10-28'),
               ('CVB-0131','2026-10-19'),('CVB-0020','2026-10-19'),('CVB-0030','2026-10-19'),
               ('CVB-0031','2026-10-19'),('CVB-0142','2026-10-31'),('CVB-0132','2026-10-31'),
               ('CVB-0136','2026-10-31'),('CVB-0139','2026-11-11')) v(ref, d)
 WHERE h.job_ref = v.ref AND h.client_account_id = 'acc-s006' AND h.invoiced_to IS NULL;

-- 2. Woodland Trust's own start date goes back to the earliest day not on 9149,
--    overriding the general 1 Dec 2026 start. Older hires that ended before
--    then are still never offered.
UPDATE public.covase_accounts
   SET billing = COALESCE(billing, '{}'::jsonb) || '{"bill_from":"2026-10-19"}'::jsonb
 WHERE id = 'acc-s006';

-- 3. Delivery / collection charges that were already on 9149 are marked as
--    invoiced elsewhere so they are not offered again: Kilner delivery (63.75),
--    Siddiqui VO73JYA delivery + collection (107.50 as one line on 9149),
--    Reed-Beale delivery (108.75).
UPDATE public.covase_hires h SET supplementaries = (
  SELECT jsonb_agg(CASE WHEN s->>'id' IN ('sp-a337791ee10b42218e9cb2d7b8206884','sp-adc4dc3c837e45e79a5ff3452d305da2',
                                           'sp-4a5dd7dc1d104d42899d74a8099b575d','sp-8bf784b8e42e46c9bdde184382d439ad')
                        THEN s || '{"billed_elsewhere":true}'::jsonb ELSE s END ORDER BY ord)
    FROM jsonb_array_elements(h.supplementaries) WITH ORDINALITY t(s, ord))
 WHERE h.job_ref IN ('CVB-0132','CVB-0131','CVB-0136') AND h.client_account_id = 'acc-s006';

-- 4. 10 Dec 2026 — settled. Fourways told Simon a hire day is 24 hours from the
--    delivery time (09:00 to 09:00 = one day), with 29 minutes' grace. So 28 days
--    from 21 Sep were up on 19 Oct and the 19th itself starts day 29, which 9149
--    did not charge. Jones, Endall and Johnson go back a day. Reed-Beale: the
--    booking's ML26VCJ is right, the supplier's invoice was wrong.
--    (Undo: set these three back to '2026-10-19'.)
UPDATE public.covase_hires SET invoiced_to = '2026-10-18'
 WHERE client_account_id = 'acc-s006' AND job_ref IN ('CVB-0020','CVB-0030','CVB-0031')
   AND invoiced_to = '2026-10-19';

-- 5. 10 Dec 2026 — the collection day is now counted by the clock (see
--    brEndDay in js/27-billing-run.js). Old code reads 'clock' as "charged".
--    (Undo: set count_end_day back to true, or Invoices → Billing set-up.)
UPDATE public.covase_config
   SET value = value || '{"count_end_day":"clock"}'::jsonb, updated_at = now()
 WHERE key = 'billing_settings';

-- Rollback:
--   UPDATE public.covase_hires SET invoiced_to = NULL
--    WHERE client_account_id = 'acc-s006'
--      AND job_ref IN ('CVB-0006','CVB-0028','CVB-0138','CVB-0131','CVB-0020','CVB-0030',
--                      'CVB-0031','CVB-0142','CVB-0132','CVB-0136','CVB-0139');
--   UPDATE public.covase_accounts SET billing = billing - 'bill_from' WHERE id = 'acc-s006';
--   Step 3: use Undo beside each charge in Ready to bill → Show older or already-invoiced charges.
