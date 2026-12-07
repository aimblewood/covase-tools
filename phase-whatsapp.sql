-- phase-whatsapp.sql  (Simon, 7 Dec 2026 — the WhatsApp dashboard moves into Covase Tools; "lock it")
-- Applied by Claude 7 Dec 2026 through the Supabase connector.
--
-- 1. Realtime: whatsapp_messages joins the supabase_realtime publication. It was
--    never in it, which is why the old standalone dashboard needed F5 to see new
--    messages. (Applied on its own earlier the same day; repeated here, duplicate-safe.)
-- 2. Lock whatsapp_messages and conversation_controls to signed-in members, as
--    phase-lock.sql did for the covase_* tables (that phase deliberately skipped
--    these two). Before: one policy "Allow anon full access" each, so anyone with
--    the anon key in the public repo could read, edit or delete customers' chats.
--    - whatsapp_messages is READ-ONLY for members (like covase_audit): replies are
--      sent and logged by n8n "Covase — WhatsApp Send" with the service key.
--    - conversation_controls: members read/write (per-conversation AI switch).
--    Writers that are NOT affected: the WhatsApp bot (n8n "Whatsappbiz") and the
--    three July 2025 "Dashboard API" workflows use the direct Postgres credential
--    "Supabase Whatsapp", which runs as role postgres and bypasses RLS (checked in
--    pg_stat_statements 7 Dec 2026: 34 inserts, all as postgres). The table's
--    AFTER INSERT trigger update_conversation_control() runs as whoever inserts,
--    so it keeps working for postgres and service_role.
--    The standalone whatsapp-dashboard.html (anon key) stops loading data after this.
-- 3. sent_by: email of the Covase Tools person who sent a reply (NULL for the bot
--    and for customer messages).

BEGIN;

DO $$ BEGIN ALTER PUBLICATION supabase_realtime ADD TABLE public.whatsapp_messages; EXCEPTION WHEN duplicate_object THEN NULL; END $$;

ALTER TABLE public.whatsapp_messages ADD COLUMN IF NOT EXISTS sent_by TEXT;

DO $$
DECLARE t TEXT; p RECORD;
BEGIN
  FOREACH t IN ARRAY ARRAY['whatsapp_messages','conversation_controls'] LOOP
    FOR p IN SELECT policyname FROM pg_policies WHERE schemaname = 'public' AND tablename = t LOOP
      EXECUTE format('DROP POLICY %I ON public.%I', p.policyname, t);
    END LOOP;
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('REVOKE ALL ON public.%I FROM anon', t);
  END LOOP;
END $$;

-- Message log: members read only.
REVOKE ALL ON public.whatsapp_messages FROM authenticated;
GRANT SELECT ON public.whatsapp_messages TO authenticated;
CREATE POLICY whatsapp_messages_members ON public.whatsapp_messages
  FOR SELECT TO authenticated USING (covase_is_member());

-- Per-conversation controls: members read and write.
REVOKE ALL ON public.conversation_controls FROM authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.conversation_controls TO authenticated;
CREATE POLICY conversation_controls_members ON public.conversation_controls
  FOR ALL TO authenticated USING (covase_is_member()) WITH CHECK (covase_is_member());

-- 4. One row per conversation for the WhatsApp screen's list (PostgREST returns at
--    most 1,000 rows, so grouping raw messages in the browser would start dropping
--    older chats). security_invoker = the reader's own RLS applies (members only).
--    last_customer_at drives the 'waiting for a reply' badge and the 24-hour notice.
CREATE OR REPLACE VIEW public.whatsapp_conversations WITH (security_invoker = true) AS
SELECT l.phone_number,
       l.id            AS last_id,
       l.message_text  AS last_message,
       l.sender_type   AS last_sender,
       l."timestamp"   AS last_timestamp,
       s.customer_name, s.wa_id, s.customer_avatar_url, s.last_customer_at, s.message_count
FROM (SELECT DISTINCT ON (phone_number) phone_number, id, message_text, sender_type, "timestamp"
        FROM public.whatsapp_messages
       ORDER BY phone_number, "timestamp" DESC, id DESC) l
JOIN (SELECT phone_number,
             (array_agg(customer_name ORDER BY "timestamp" DESC) FILTER (WHERE customer_name IS NOT NULL AND customer_name <> phone_number))[1] AS customer_name,
             (array_agg(wa_id ORDER BY "timestamp" DESC) FILTER (WHERE wa_id IS NOT NULL))[1] AS wa_id,
             (array_agg(customer_avatar_url ORDER BY "timestamp" DESC) FILTER (WHERE customer_avatar_url IS NOT NULL))[1] AS customer_avatar_url,
             max("timestamp") FILTER (WHERE sender_type = 'customer') AS last_customer_at,
             count(*) AS message_count
        FROM public.whatsapp_messages
       GROUP BY phone_number) s USING (phone_number);
REVOKE ALL ON public.whatsapp_conversations FROM anon;
GRANT SELECT ON public.whatsapp_conversations TO authenticated;

COMMIT;

-- ROLLBACK (restores the old open access in one go; leaves sent_by and realtime in place):
-- BEGIN;
-- DROP VIEW IF EXISTS public.whatsapp_conversations;
-- DROP POLICY IF EXISTS whatsapp_messages_members ON public.whatsapp_messages;
-- DROP POLICY IF EXISTS conversation_controls_members ON public.conversation_controls;
-- CREATE POLICY "Allow anon full access" ON public.whatsapp_messages FOR ALL TO anon USING (true) WITH CHECK (true);
-- CREATE POLICY "Allow anon full access" ON public.conversation_controls FOR ALL TO anon USING (true) WITH CHECK (true);
-- GRANT ALL ON public.whatsapp_messages, public.conversation_controls TO anon, authenticated;
-- COMMIT;
-- Realtime off again: ALTER PUBLICATION supabase_realtime DROP TABLE public.whatsapp_messages;
