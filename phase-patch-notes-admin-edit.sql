-- ══════════════════════════════════════════════════════════════════════════
-- phase-patch-notes-admin-edit.sql — Updates: the global admin can edit and remove notes
-- Simon, 12 Dec 2026 ("let me as global admin have some edit/delete
-- functionality on the update notes").
--
--   Until now the browser could only READ covase_patch_notes.  This lets an
--   GLOBAL ADMIN — Simon alone ("i want me as a global admin alone", same day),
--   not every admin — change the wording of a note and remove / restore it.
--   covase_is_global_admin() = an active admin login (covase_is_admin(), which
--   also honours two-step sign-in) whose Auth account is simon.homer@covase.co.uk
--   (read from auth.users, which the browser cannot write).  Everyone else,
--   other admins included, still reads only.
--     · Column grant: only type, title, summary, points and deleted_at can be
--       written from the browser at all (not id, live_at, area, needs, image…).
--     · Remove = deleted_at stamp, never DELETE (no DELETE grant).
--     · A trigger stamps who/when (edited_at / edited_by, deleted_by) and
--       refuses a browser "restore" of a note he did not remove — i.e. a
--       note Claude is holding back until its pull request is merged
--       (deleted_at set, deleted_by NULL) can't be published from the screen.
--   Work done by Claude through the Supabase tools (no login) is untouched.
--
-- Idempotent.  Rollback at the bottom.
-- ══════════════════════════════════════════════════════════════════════════
ALTER TABLE public.covase_patch_notes
  ADD COLUMN IF NOT EXISTS edited_at  timestamptz,
  ADD COLUMN IF NOT EXISTS edited_by  text,
  ADD COLUMN IF NOT EXISTS deleted_by text;

GRANT UPDATE (type, title, summary, points, deleted_at) ON public.covase_patch_notes TO authenticated;

CREATE OR REPLACE FUNCTION public.covase_is_global_admin() RETURNS boolean
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS
$$ SELECT public.covase_is_admin()
      AND EXISTS (SELECT 1 FROM auth.users u WHERE u.id = auth.uid() AND lower(u.email) = 'simon.homer@covase.co.uk') $$;
REVOKE ALL ON FUNCTION public.covase_is_global_admin() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.covase_is_global_admin() TO authenticated;

DROP POLICY IF EXISTS covase_patch_notes_admin_update ON public.covase_patch_notes;
CREATE POLICY covase_patch_notes_admin_update ON public.covase_patch_notes
  FOR UPDATE TO authenticated
  USING (public.covase_is_global_admin())
  WITH CHECK (public.covase_is_global_admin());

CREATE OR REPLACE FUNCTION public.covase_patch_notes_stamp() RETURNS trigger
  LANGUAGE plpgsql SET search_path = public AS
$$
DECLARE who text;
BEGIN
  IF auth.uid() IS NULL THEN RETURN NEW; END IF;          -- Claude / service work: leave as written
  who := COALESCE(auth.jwt() ->> 'email', auth.uid()::text);
  IF OLD.deleted_at IS NULL AND NEW.deleted_at IS NOT NULL THEN
    NEW.deleted_at := now();  NEW.deleted_by := who;      -- removed from the screen
  ELSIF OLD.deleted_at IS NOT NULL AND NEW.deleted_at IS NULL THEN
    IF OLD.deleted_by IS NULL THEN
      RAISE EXCEPTION 'This update is being held back until its change is live and cannot be restored from the screen';
    END IF;
    NEW.deleted_by := NULL;                               -- put back
  ELSE
    NEW.deleted_at := OLD.deleted_at;                     -- the stamp itself can't be moved
    NEW.edited_at := now();  NEW.edited_by := who;        -- wording changed
  END IF;
  RETURN NEW;
END
$$;
DROP TRIGGER IF EXISTS covase_patch_notes_stamp ON public.covase_patch_notes;
CREATE TRIGGER covase_patch_notes_stamp BEFORE UPDATE ON public.covase_patch_notes
  FOR EACH ROW EXECUTE FUNCTION public.covase_patch_notes_stamp();

-- ── Rollback ────────────────────────────────────────────────────────────────
--   DROP TRIGGER IF EXISTS covase_patch_notes_stamp ON public.covase_patch_notes;
--   DROP FUNCTION IF EXISTS public.covase_patch_notes_stamp();
--   DROP POLICY IF EXISTS covase_patch_notes_admin_update ON public.covase_patch_notes;
--   DROP FUNCTION IF EXISTS public.covase_is_global_admin();
--   REVOKE UPDATE (type, title, summary, points, deleted_at) ON public.covase_patch_notes FROM authenticated;
--   ALTER TABLE public.covase_patch_notes DROP COLUMN IF EXISTS edited_at, DROP COLUMN IF EXISTS edited_by, DROP COLUMN IF EXISTS deleted_by;
