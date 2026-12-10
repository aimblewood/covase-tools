-- phase-fuel-markup-default.sql — 10 Dec 2026
-- Simon: "we dont usually mark up anything other than the movement charge".
-- The movement form's "Fuel markup %" box used to start at 20 on every new job,
-- so every movement was saved with fuel_markup_pct = 20 whether or not anyone
-- chose it (the only two jobs that ever had a fuel cost, CVM-0002 and CVM-0019,
-- were both set to 0 by hand). The form now starts at 0. This clears the old
-- default from the jobs that have no fuel cost yet, so fuel added later (by hand
-- or from a supplier invoice) goes to the client at cost unless a markup is typed.
-- No amount changes: with no fuel cost on these jobs the markup was worth nothing.
-- Idempotent.

UPDATE covase_movements
   SET fuel_markup_pct = 0
 WHERE fuel_markup_pct = 20
   AND coalesce(actual_fuel_cost, 0) = 0;

-- ROLLBACK (the 22 jobs changed on 10 Dec 2026):
-- UPDATE covase_movements SET fuel_markup_pct = 20 WHERE id IN (
--  'mov-1782731297658','mov-1786613596280','mov-1786699678021','mov-1787137106466',
--  'mov-1787307741525','mov-1787562391899','mov-1787667858904','mov-1787734384233',
--  'mov-1788862819222','mov-1789381648370','mov-1790160857436','mov-1790330934369',
--  'mov-1791814708496','mov-1791978147075','mov-1792057893263','mov-1793359195209',
--  'mov-1794925443876','mov-1794997608927','mov-1795013882597','mov-1796303842451',
--  'mov-1796643427034','mov-1796812552646');
