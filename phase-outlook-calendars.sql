-- phase-outlook-calendars.sql
-- Outlook calendars shown on the Covase Tools calendar (Simon, 9 Dec 2026).
--
-- One row per Outlook calendar the mailbox owner has chosen to show. The
-- events themselves are never stored: n8n "Covase — Calendar Entry"
-- (action 'events') reads them from Outlook on request, and only for the
-- calendars listed here.
--
--   mailbox     whose Outlook it is (lower-case). n8n only serves rows for the
--               mailbox its credential belongs to.
--   enabled     false = switched off, settings kept.
--   shared      false = only the mailbox owner sees it; true = every staff login.
--   account_id  optional client link: the entries take that client's colour
--               and filter with that client on the calendar.
--   colour      own colour when not linked to a client (#rrggbb, NULL = Outlook's).
--
-- Rules (RLS): staff can read a row if it is shared or the mailbox is their
-- own sign-in email; only the mailbox owner can add, change or remove rows.
-- Idempotent. Rollback at the bottom.

CREATE TABLE IF NOT EXISTS public.covase_outlook_calendars (
  id             text PRIMARY KEY,
  mailbox        text NOT NULL,
  name           text NOT NULL,
  enabled        boolean NOT NULL DEFAULT true,
  shared         boolean NOT NULL DEFAULT false,
  account_id     text REFERENCES public.covase_accounts(id) ON DELETE SET NULL,
  colour         text,
  outlook_colour text,
  created_at     timestamptz NOT NULL DEFAULT now(),
  updated_at     timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT covase_outlook_calendars_colour_hex CHECK (colour IS NULL OR colour ~ '^#[0-9a-fA-F]{6}$'),
  CONSTRAINT covase_outlook_calendars_mailbox_lower CHECK (mailbox = lower(mailbox))
);
COMMENT ON TABLE public.covase_outlook_calendars IS 'Outlook calendars chosen to show on the Covase Tools calendar. Events are read live via n8n, never stored.';

ALTER TABLE public.covase_outlook_calendars ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.covase_outlook_calendars FROM anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.covase_outlook_calendars TO authenticated;

DROP POLICY IF EXISTS covase_outlook_calendars_read ON public.covase_outlook_calendars;
CREATE POLICY covase_outlook_calendars_read ON public.covase_outlook_calendars
  FOR SELECT TO authenticated
  USING (public.covase_is_member() AND (shared OR mailbox = lower(coalesce(auth.jwt()->>'email',''))));

DROP POLICY IF EXISTS covase_outlook_calendars_insert ON public.covase_outlook_calendars;
CREATE POLICY covase_outlook_calendars_insert ON public.covase_outlook_calendars
  FOR INSERT TO authenticated
  WITH CHECK (public.covase_is_member() AND mailbox = lower(coalesce(auth.jwt()->>'email','')));

DROP POLICY IF EXISTS covase_outlook_calendars_update ON public.covase_outlook_calendars;
CREATE POLICY covase_outlook_calendars_update ON public.covase_outlook_calendars
  FOR UPDATE TO authenticated
  USING (public.covase_is_member() AND mailbox = lower(coalesce(auth.jwt()->>'email','')))
  WITH CHECK (public.covase_is_member() AND mailbox = lower(coalesce(auth.jwt()->>'email','')));

DROP POLICY IF EXISTS covase_outlook_calendars_delete ON public.covase_outlook_calendars;
CREATE POLICY covase_outlook_calendars_delete ON public.covase_outlook_calendars
  FOR DELETE TO authenticated
  USING (public.covase_is_member() AND mailbox = lower(coalesce(auth.jwt()->>'email','')));

-- Rollback:
--   DROP TABLE IF EXISTS public.covase_outlook_calendars;
