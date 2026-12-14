-- phase-form-layouts.sql  (Simon, 12 Dec 2026)
-- "Edit layout" on forms keeps its data in covase_config under the key
-- 'form_layouts' ({<form key>: {sections:[{id,title,items:[{id,w}]}], hidden:[ids]}}).
-- Only admins may change a layout. Every member can already write any
-- covase_config row (covase_config_members), so three RESTRICTIVE policies
-- narrow writes to that one key to admins. Reading it, and every other key,
-- is unchanged. No table, column or data change. Idempotent.

DROP POLICY IF EXISTS covase_config_layouts_admin_ins ON public.covase_config;
CREATE POLICY covase_config_layouts_admin_ins ON public.covase_config
  AS RESTRICTIVE FOR INSERT TO authenticated
  WITH CHECK (key <> 'form_layouts' OR public.covase_is_admin());

DROP POLICY IF EXISTS covase_config_layouts_admin_upd ON public.covase_config;
CREATE POLICY covase_config_layouts_admin_upd ON public.covase_config
  AS RESTRICTIVE FOR UPDATE TO authenticated
  USING (key <> 'form_layouts' OR public.covase_is_admin())
  WITH CHECK (key <> 'form_layouts' OR public.covase_is_admin());

DROP POLICY IF EXISTS covase_config_layouts_admin_del ON public.covase_config;
CREATE POLICY covase_config_layouts_admin_del ON public.covase_config
  AS RESTRICTIVE FOR DELETE TO authenticated
  USING (key <> 'form_layouts' OR public.covase_is_admin());

-- Rollback:
-- DROP POLICY IF EXISTS covase_config_layouts_admin_ins ON public.covase_config;
-- DROP POLICY IF EXISTS covase_config_layouts_admin_upd ON public.covase_config;
-- DROP POLICY IF EXISTS covase_config_layouts_admin_del ON public.covase_config;
-- DELETE FROM public.covase_config WHERE key = 'form_layouts';   -- only to drop the saved layouts too
