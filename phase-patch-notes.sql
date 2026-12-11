-- ══════════════════════════════════════════════════════════════════════════
-- phase-patch-notes.sql — Patch notes: what has changed in ORBIS, for staff
-- Simon, 11 Dec 2026.  Applied by Claude 11 Dec 2026.
--
--   covase_patch_notes       one row per change, in plain words.  Members can
--                            only READ it; rows are written by Claude through
--                            the Supabase tools as part of finishing each piece
--                            of work (no write grant to the browser at all).
--                            needs = who may see it: a sidebar module key,
--                            'everyone', 'admin' or 'customise' (checked in the
--                            browser the same way the sidebar is).  In title /
--                            summary / points, {key} = that screen's sidebar
--                            name and *text* = bold.  A wrong note gets
--                            deleted_at, never DELETE.
--   covase_patch_notes_seen  one row per login: the time up to which that
--                            person has read the notes.  Own row only.
--
-- Idempotent.  Rollback at the bottom.
-- ══════════════════════════════════════════════════════════════════════════
CREATE TABLE IF NOT EXISTS public.covase_patch_notes (
  id         text PRIMARY KEY,                      -- short slug, e.g. 'file-names'
  live_at    timestamptz NOT NULL DEFAULT now(),    -- when the change reached staff
  type       text NOT NULL CHECK (type IN ('new','improved','fixed')),
  area       text NOT NULL,                         -- sidebar key of the screen it is about, or a plain word (Ask, Settings, Sidebar)
  needs      text NOT NULL DEFAULT 'everyone',
  title      text NOT NULL,
  summary    text NOT NULL,
  points     jsonb NOT NULL DEFAULT '[]'::jsonb,    -- array of strings
  image      text,                                  -- path of a picture in the site, e.g. img/patch-notes/x.jpg
  ask        text,                                  -- question put in Ask's box by 'Ask how it works'
  go         text,                                  -- screen to open if not the area's own ('ask', 'settings', a view id)
  big        boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz
);
CREATE INDEX IF NOT EXISTS covase_patch_notes_live_idx ON public.covase_patch_notes (live_at DESC);

CREATE TABLE IF NOT EXISTS public.covase_patch_notes_seen (
  user_id    uuid PRIMARY KEY DEFAULT auth.uid(),
  seen_at    timestamptz NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now()
);

COMMENT ON TABLE public.covase_patch_notes      IS 'Patch notes shown to staff. Read-only for members; written by Claude with each piece of work.';
COMMENT ON TABLE public.covase_patch_notes_seen IS 'Per login: patch notes read up to this time.';

ALTER TABLE public.covase_patch_notes      ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.covase_patch_notes_seen ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.covase_patch_notes, public.covase_patch_notes_seen FROM anon, authenticated;
GRANT SELECT ON public.covase_patch_notes TO authenticated;
GRANT SELECT, INSERT, UPDATE ON public.covase_patch_notes_seen TO authenticated;

DROP POLICY IF EXISTS covase_patch_notes_read ON public.covase_patch_notes;
CREATE POLICY covase_patch_notes_read ON public.covase_patch_notes
  FOR SELECT TO authenticated USING (public.covase_is_member());
DROP POLICY IF EXISTS covase_patch_notes_seen_own ON public.covase_patch_notes_seen;
CREATE POLICY covase_patch_notes_seen_own ON public.covase_patch_notes_seen
  FOR ALL TO authenticated
  USING (user_id = auth.uid() AND public.covase_is_member())
  WITH CHECK (user_id = auth.uid() AND public.covase_is_member());

DO $$ BEGIN ALTER PUBLICATION supabase_realtime ADD TABLE public.covase_patch_notes; EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- ── First notes (9–11 Dec 2026) ─────────────────────────────────────────────
INSERT INTO public.covase_patch_notes (id, live_at, type, area, needs, title, summary, points, image, ask, go, big) VALUES
  ('file-names', '2026-12-11T15:27:00+00', 'improved', 'outgoing', 'outgoing', 'Files are named the way we have always named them', 'Every file ORBIS makes is now named the Covase way: client first, then what it is, number last. No more renaming before you save or send.', '["Invoices, credit notes, summary sheets, quotes, purchase orders and reports all follow it, for example *woodland trust hire cars invoice 9169*.","A client’s short name can be set on their account, in *Name used in file names*.","Files you upload keep the name they arrive with."]'::jsonb, NULL, NULL, NULL, false),
  ('next-step', '2026-12-11T13:09:00+00', 'improved', 'received', 'received', 'One clear next step for every supplier invoice', '{received} now tells you the one thing each invoice is waiting for, and gives you one button to do it.', '["A new *Next step* column: Check it, Bill the client, On a draft, Billed, or Our own cost.","Open an invoice and the main button does the next job for you, such as *Create the client’s invoice*.","You can drop a supplier’s PDF straight onto {hires-recharge} as well."]'::jsonb, 'img/patch-notes/next-step.jpg', 'How do I bill a client from a supplier invoice?', NULL, true),
  ('charge-types', '2026-12-11T13:05:00+00', 'new', 'outgoing', 'outgoing', 'Charge types, fees and purchase orders', 'Pick a charge type on an invoice and ORBIS fills in more of it for you.', '["*Management fees* and *Set-up fee* write the wording and work out the amount.","Each client’s fees, and one purchase order per charge type, are kept on their account under *Edit fees and POs*.","A movement’s customer reference now becomes the PO on its invoice, so it is only typed once."]'::jsonb, 'img/patch-notes/charge-types.jpg', 'How do I raise a management fee invoice?', NULL, false),
  ('supplier-account', '2026-12-11T11:45:00+00', 'new', 'received', 'received', 'Create a supplier’s account straight from their invoice', 'When a supplier isn’t on the system yet, you can add them from the invoice in front of you, already filled in.', '["Name, address, contact, VAT and company number are read off the invoice.","If an account looks like the same supplier, you are offered that one to link instead.","Bank details go in the account’s notes, with a reminder to confirm them by phone before the first payment."]'::jsonb, 'img/patch-notes/supplier-account.jpg', 'How do I create a supplier account from an invoice?', NULL, false),
  ('ask-how-to', '2026-12-11T10:06:00+00', 'new', 'Ask', 'everyone', 'Ask can now show you how to do things', 'As well as answering questions about the data, Ask now explains how to use ORBIS itself, step by step.', '["Try “How do I off-hire a car?” or “Where do I add a purchase order?”","It knows which screen you are on, so “What does this button do?” works.","Answers include a link that takes you to the right screen."]'::jsonb, NULL, NULL, 'ask', false),
  ('dropdown-lists', '2026-12-10T17:55:00+00', 'new', 'Settings', 'admin', 'Dropdown lists you can change yourself', 'Admins can now add, hide and re-order the choices in 26 dropdowns, without asking for a change.', '["Find it in Settings, under *Dropdown lists*.","Hiding a choice never changes old records. They keep what was picked at the time."]'::jsonb, NULL, NULL, 'settings', false),
  ('sidebar-rename', '2026-12-10T16:10:00+00', 'improved', 'Sidebar', 'customise', 'Rename anything in the sidebar', 'In the sidebar organiser, double-click an item to give it the name your team actually uses.', '["The new name shows for everyone.","Leave the box empty to go back to the standard name."]'::jsonb, NULL, NULL, NULL, false),
  ('same-car-twice', '2026-12-10T16:06:00+00', 'fixed', 'hires-recharge', 'hires-recharge', 'The same car on two bookings can’t be billed twice', 'If two bookings for one client share a car and overlap, {hires-recharge} now flags both and ticks neither until you choose which one to bill.', '[]'::jsonb, NULL, NULL, NULL, false),
  ('not-billed-by-us', '2026-12-10T15:54:00+00', 'new', 'hires-pipeline', 'hires-pipeline', 'Bookings that someone else bills', 'A booking can now be marked *Not billed by us*, for hires arranged through a third party who bills the client direct.', '["It still shows on the board and the calendar so you can keep an eye on it.","It is never offered for invoicing and counts as nil cost and nil profit."]'::jsonb, NULL, NULL, NULL, false),
  ('gocardless', '2026-12-10T15:07:00+00', 'new', 'outgoing', 'outgoing', 'Collect Direct Debit invoices through GoCardless', 'Issue an invoice for a Direct Debit client and ORBIS offers to set up the collection there and then.', '["You choose the date. Nothing is collected without your say-so.","When the money arrives, the invoice is marked paid for you.","A failed collection appears under Needs someone on the {command-centre}."]'::jsonb, NULL, 'How do I collect an invoice by Direct Debit?', NULL, false),
  ('licence-billing', '2026-12-10T14:35:00+00', 'new', 'hires-recharge', 'hires-recharge', 'Licence checks, ready to recharge', 'Drop Drivetech’s monthly spreadsheet onto the new *Licence checks* tab and ORBIS sorts which checks to charge and drafts each client’s invoice.', '["Nominee, ad hoc and extra checks are charged. A fleet driver’s yearly check is not.","Every invoice names the people checked."]'::jsonb, NULL, NULL, NULL, false),
  ('supplier-matching', '2026-12-10T12:42:00+00', 'new', 'received', 'received', 'Supplier invoices are matched to the job', 'Each line of a supplier’s invoice is now matched to its booking or movement, and you are shown where their figures differ from ours.', '["Matched on our job number, their reference or the registration.","One button brings the job into line: a day rate, a fuel cost, an extra.","A new list shows jobs still waiting for a supplier’s invoice."]'::jsonb, NULL, NULL, NULL, false),
  ('fuel-at-cost', '2026-12-10T11:03:00+00', 'improved', 'movements', 'movements', 'Fuel goes to the client at cost', 'New movements no longer start with a 20% fuel markup. Type one on the job only when you want it.', '[]'::jsonb, NULL, NULL, NULL, false),
  ('billing', '2026-12-09T22:26:00+00', 'new', 'outgoing', 'outgoing', 'Invoicing now lives in ORBIS', 'Raise, number, send and track client invoices here. It replaces the invoice log spreadsheet and the Word template.', '["{hires-recharge} gathers hire days and finished movements that haven’t been invoiced yet.","{outgoing} holds drafts, issued invoices, credit notes and what is owed.","{received} reads a supplier’s PDF for you."]'::jsonb, NULL, 'How do I raise an invoice?', NULL, false),
  ('outlook', '2026-12-09T18:40:00+00', 'new', 'calendar', 'calendar', 'Outlook calendars on the Calendar', 'Chosen Outlook calendars can now sit alongside hires and movements, coloured by client.', '["Read-only. Nothing is ever written back to Outlook."]'::jsonb, NULL, NULL, NULL, false),
  ('calendar', '2026-12-09T15:10:00+00', 'new', 'calendar', 'calendar', 'A calendar of every delivery, collection and movement', 'One calendar for short hires and movements, coloured by client, with month, timeline and agenda views.', '[]'::jsonb, NULL, NULL, NULL, false),
  ('command-centre', '2026-12-09T11:20:00+00', 'new', 'command-centre', 'command-centre', 'The {command-centre} is your new start screen', 'Headline numbers, the week ahead and everything that needs someone, on one page.', '[]'::jsonb, NULL, NULL, NULL, false),
  ('wa-number', '2026-12-09T09:45:00+00', 'improved', 'whatsapp', 'whatsapp', 'Our WhatsApp number, where you can see it', 'The Covase WhatsApp number now sits at the top of the WhatsApp screen. Click it to copy.', '[]'::jsonb, NULL, NULL, NULL, false)
ON CONFLICT (id) DO NOTHING;

INSERT INTO public.covase_patch_notes (id, live_at, type, area, needs, title, summary, points, ask, big) VALUES
  ('patch-notes', now(), 'new', 'patch-notes', 'everyone', 'Patch notes: see what has changed', 'This screen. Every change to ORBIS is written up here in plain words, newest first, so you never have to wonder what moved.', '["The red number beside *Patch notes* in the sidebar is how many you haven’t read. It follows your login, on any computer or phone.","You only see changes to the screens you use.","Each note can take you to the screen, or ask Ask to explain it."]'::jsonb, 'How do patch notes work?', false)
ON CONFLICT (id) DO NOTHING;

-- ── Rollback ────────────────────────────────────────────────────────────────
--   ALTER PUBLICATION supabase_realtime DROP TABLE public.covase_patch_notes;
--   DROP TABLE IF EXISTS public.covase_patch_notes_seen;
--   DROP TABLE IF EXISTS public.covase_patch_notes;
