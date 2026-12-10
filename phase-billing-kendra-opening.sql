-- phase-billing-kendra-opening.sql
-- Kendra Energy Solutions: short-hire opening position for billing (10 Dec 2026).
--
-- Kendra's hires were invoiced by hand in 28-day blocks until early December. Ready to bill only offers
-- days from 1 Dec 2026 unless the client has its own start date and each hire says what it was invoiced to,
-- so the days between each hire's last hand invoice and 30 Nov would never have been billed.
-- Read from the filed invoices (SharePoint, Documents from Server/Invoices) against the invoice log:
--
--   CVB-0140 William Wood  YG76KWH  9153 (19 Nov)  21/10 - 19/11, 29 days  -> invoiced to 18 Nov
--   CVB-0125 Allan Sexton  DN26SNZ  9160 (3 Dec)   30/10 - 27/11, 28 days  -> invoiced to 26 Nov
--   CVB-0133 James Bryan   PK76AXF  9159 (3 Dec)   30/10 - 27/11, 28 days  -> invoiced to 26 Nov
--   CVB-0153 Gordon Henry  HN74TWV  9158 (3 Dec)   30/10 - 27/11, 28 days  -> invoiced to 26 Nov
--   CVB-0134 Gordon Henry  HN74TWV  the same hire keyed twice (marked off-hired with no end date on 3 Dec,
--                                   three minutes before CVB-0153 was made) -> same date, so neither is
--                                   offered for days already invoiced. Ready to bill flags the pair.
--   CVB-0137 Matt Lyons    LA26BTO  9164 (4 Dec)   03/11 - 01/12, 28 days  -> invoiced to 30 Nov
--   CVB-0010 Matt Lyons             the earlier booking for the same driver (KN26LHJ on invoices 9092/9107,
--                                   swapped to LA26BTO on 11 Sep = CVB-0137). It now carries LA26BTO and an
--                                   end date of 8 Dec, so December would be offered on both. Everything it
--                                   stood for was invoiced by hand; marked invoiced to its end date so only
--                                   CVB-0137 is billed from 1 Dec.
--
-- As with WT and Stihl, the 'to' date on a hand invoice is the next day to bill (28 days from 30/10 run
-- to 26/11). Kendra's start date becomes 19 Nov, the earliest day not yet invoiced (William Wood).
-- Hires that ended before then (Wood YA75JZK / MT26WZN, Elliot, Davis, Maxwell, Caffrey) were invoiced in
-- full on 9072, 9096, 9123, 9082, 9091, 9114, 9127 and 9119 and need nothing.
--
-- Checked the same way, nothing to set: Blesma (Vanessa Lucas 9074, Tom Hall 9111), Haddenham (Amber Moyce
-- 9101, Rory O'Connor 9144) - every hire ended and was invoiced to its last day. Novum has no hire since 2025.

UPDATE covase_hires SET invoiced_to='2026-11-18' WHERE job_ref='CVB-0140' AND client_account_id='acc-s004' AND invoiced_to IS NULL;
UPDATE covase_hires SET invoiced_to='2026-11-26' WHERE job_ref IN ('CVB-0125','CVB-0133','CVB-0153','CVB-0134') AND client_account_id='acc-s004' AND invoiced_to IS NULL;
UPDATE covase_hires SET invoiced_to='2026-11-30' WHERE job_ref='CVB-0137' AND client_account_id='acc-s004' AND invoiced_to IS NULL;
UPDATE covase_hires SET invoiced_to='2026-12-08' WHERE job_ref='CVB-0010' AND client_account_id='acc-s004' AND invoiced_to IS NULL;
UPDATE covase_accounts SET billing = COALESCE(billing,'{}'::jsonb) || '{"bill_from":"2026-11-19"}'::jsonb WHERE id='acc-s004';

-- Rollback:
-- UPDATE covase_hires SET invoiced_to=NULL WHERE job_ref IN ('CVB-0140','CVB-0125','CVB-0133','CVB-0153','CVB-0134','CVB-0137','CVB-0010') AND client_account_id='acc-s004';
-- UPDATE covase_accounts SET billing = billing - 'bill_from' WHERE id='acc-s004';
