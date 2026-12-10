-- phase-dropdown-lists.sql  (Simon, 10 Dec 2026)
-- Settings → Dropdown lists keeps its data in covase_config under the key
-- 'dropdown_lists'. Simon: only admins may change the lists. Every member can
-- already write any covase_config row (covase_config_members), so three
-- RESTRICTIVE policies narrow writes to that one key to admins. Reading it, and
-- every other key, is unchanged. No table, column or data change.
-- Idempotent.

DROP POLICY IF EXISTS covase_config_dropdown_admin_ins ON public.covase_config;
CREATE POLICY covase_config_dropdown_admin_ins ON public.covase_config
  AS RESTRICTIVE FOR INSERT TO authenticated
  WITH CHECK (key <> 'dropdown_lists' OR public.covase_is_admin());

DROP POLICY IF EXISTS covase_config_dropdown_admin_upd ON public.covase_config;
CREATE POLICY covase_config_dropdown_admin_upd ON public.covase_config
  AS RESTRICTIVE FOR UPDATE TO authenticated
  USING (key <> 'dropdown_lists' OR public.covase_is_admin())
  WITH CHECK (key <> 'dropdown_lists' OR public.covase_is_admin());

DROP POLICY IF EXISTS covase_config_dropdown_admin_del ON public.covase_config;
CREATE POLICY covase_config_dropdown_admin_del ON public.covase_config
  AS RESTRICTIVE FOR DELETE TO authenticated
  USING (key <> 'dropdown_lists' OR public.covase_is_admin());

-- Rollback:
-- DROP POLICY IF EXISTS covase_config_dropdown_admin_ins ON public.covase_config;
-- DROP POLICY IF EXISTS covase_config_dropdown_admin_upd ON public.covase_config;
-- DROP POLICY IF EXISTS covase_config_dropdown_admin_del ON public.covase_config;
-- DELETE FROM public.covase_config WHERE key = 'dropdown_lists';   -- only to drop the saved lists too
