-- phase-whatsapp-manage.sql — managing WhatsApp chats in Covase Tools (Simon, 7 Dec 2026)
-- Delete messages / whole chats (soft: hidden, kept, undoable), archive, rename + notes,
-- link a chat to a CRM contact, and columns for photos / voice notes the bot will store.
-- Messages stay READ-ONLY for members (phase-whatsapp.sql): deleting goes through two
-- SECURITY DEFINER functions that only stamp deleted_at, so nobody can edit what was said.
-- Idempotent. Rollback at the bottom.

BEGIN;

-- 1. Messages: soft delete + media
ALTER TABLE public.whatsapp_messages
  ADD COLUMN IF NOT EXISTS deleted_at   timestamptz,
  ADD COLUMN IF NOT EXISTS deleted_by   text,
  ADD COLUMN IF NOT EXISTS delete_batch uuid,
  ADD COLUMN IF NOT EXISTS media_type   text,   -- image / audio / video / document / sticker
  ADD COLUMN IF NOT EXISTS media_path   text,   -- key in the private 'whatsapp-media' bucket
  ADD COLUMN IF NOT EXISTS media_mime   text;
CREATE INDEX IF NOT EXISTS whatsapp_messages_phone_ts ON public.whatsapp_messages (phone_number, "timestamp");
CREATE INDEX IF NOT EXISTS whatsapp_messages_delete_batch ON public.whatsapp_messages (delete_batch) WHERE delete_batch IS NOT NULL;

-- 2. Chat settings (members already read/write conversation_controls)
ALTER TABLE public.conversation_controls
  ADD COLUMN IF NOT EXISTS display_name text,
  ADD COLUMN IF NOT EXISTS notes        text,
  ADD COLUMN IF NOT EXISTS archived_at  timestamptz,
  ADD COLUMN IF NOT EXISTS archived_by  text,
  ADD COLUMN IF NOT EXISTS contact_id   text;
DO $$ BEGIN
  ALTER TABLE public.conversation_controls
    ADD CONSTRAINT conversation_controls_contact_fk FOREIGN KEY (contact_id)
    REFERENCES public.covase_contacts(id) ON DELETE SET NULL;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- 3. Delete / undo (members only; stamps, never removes)
CREATE OR REPLACE FUNCTION public.whatsapp_delete_messages(p_ids int[])
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE b uuid := gen_random_uuid(); n int;
BEGIN
  IF NOT covase_is_member() THEN RAISE EXCEPTION 'Not allowed' USING ERRCODE = '42501'; END IF;
  IF p_ids IS NULL OR cardinality(p_ids) = 0 THEN RAISE EXCEPTION 'Nothing to delete'; END IF;
  UPDATE whatsapp_messages
     SET deleted_at = now(), deleted_by = coalesce(auth.jwt()->>'email', auth.uid()::text), delete_batch = b
   WHERE id = ANY(p_ids) AND deleted_at IS NULL;
  GET DIAGNOSTICS n = ROW_COUNT;
  RETURN jsonb_build_object('batch', b, 'count', n);
END $$;

CREATE OR REPLACE FUNCTION public.whatsapp_delete_chat(p_phone text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE b uuid := gen_random_uuid(); n int;
BEGIN
  IF NOT covase_is_member() THEN RAISE EXCEPTION 'Not allowed' USING ERRCODE = '42501'; END IF;
  IF coalesce(p_phone, '') = '' THEN RAISE EXCEPTION 'No chat'; END IF;
  UPDATE whatsapp_messages
     SET deleted_at = now(), deleted_by = coalesce(auth.jwt()->>'email', auth.uid()::text), delete_batch = b
   WHERE phone_number = p_phone AND deleted_at IS NULL;
  GET DIAGNOSTICS n = ROW_COUNT;
  RETURN jsonb_build_object('batch', b, 'count', n);
END $$;

CREATE OR REPLACE FUNCTION public.whatsapp_restore(p_batch uuid)
RETURNS int LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE n int;
BEGIN
  IF NOT covase_is_member() THEN RAISE EXCEPTION 'Not allowed' USING ERRCODE = '42501'; END IF;
  UPDATE whatsapp_messages SET deleted_at = NULL, deleted_by = NULL, delete_batch = NULL WHERE delete_batch = p_batch;
  GET DIAGNOSTICS n = ROW_COUNT;
  RETURN n;
END $$;

REVOKE ALL ON FUNCTION public.whatsapp_delete_messages(int[]) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.whatsapp_delete_chat(text)      FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.whatsapp_restore(uuid)          FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.whatsapp_delete_messages(int[]) TO authenticated;
GRANT EXECUTE ON FUNCTION public.whatsapp_delete_chat(text)      TO authenticated;
GRANT EXECUTE ON FUNCTION public.whatsapp_restore(uuid)          TO authenticated;

-- 4. Conversation list: ignore deleted messages; add chat settings (new columns go at the end)
--    archived = archived since the customer last wrote, so a new message brings the chat back.
CREATE OR REPLACE VIEW public.whatsapp_conversations WITH (security_invoker = true) AS
SELECT l.phone_number,
       l.id            AS last_id,
       l.message_text  AS last_message,
       l.sender_type   AS last_sender,
       l."timestamp"   AS last_timestamp,
       s.customer_name, s.wa_id, s.customer_avatar_url, s.last_customer_at, s.message_count,
       l.media_type    AS last_media_type,
       cc.display_name, cc.notes, cc.archived_at, cc.contact_id,
       (cc.archived_at IS NOT NULL AND cc.archived_at >= coalesce(s.last_customer_at, '-infinity'::timestamptz)) AS archived
FROM (SELECT DISTINCT ON (phone_number) phone_number, id, message_text, sender_type, "timestamp", media_type
        FROM public.whatsapp_messages
       WHERE deleted_at IS NULL
       ORDER BY phone_number, "timestamp" DESC, id DESC) l
JOIN (SELECT phone_number,
             (array_agg(customer_name ORDER BY "timestamp" DESC) FILTER (WHERE customer_name IS NOT NULL AND customer_name <> phone_number))[1] AS customer_name,
             (array_agg(wa_id ORDER BY "timestamp" DESC) FILTER (WHERE wa_id IS NOT NULL))[1] AS wa_id,
             (array_agg(customer_avatar_url ORDER BY "timestamp" DESC) FILTER (WHERE customer_avatar_url IS NOT NULL))[1] AS customer_avatar_url,
             max("timestamp") FILTER (WHERE sender_type = 'customer') AS last_customer_at,
             count(*) AS message_count
        FROM public.whatsapp_messages
       WHERE deleted_at IS NULL
       GROUP BY phone_number) s USING (phone_number)
LEFT JOIN public.conversation_controls cc USING (phone_number);
REVOKE ALL ON public.whatsapp_conversations FROM anon;
GRANT SELECT ON public.whatsapp_conversations TO authenticated;

-- 5. Photos / voice notes: private bucket, members read via signed links; n8n writes with the service key
INSERT INTO storage.buckets (id, name, public) VALUES ('whatsapp-media', 'whatsapp-media', false)
ON CONFLICT (id) DO NOTHING;
DROP POLICY IF EXISTS whatsapp_media_read ON storage.objects;
CREATE POLICY whatsapp_media_read ON storage.objects FOR SELECT TO authenticated
  USING (bucket_id = 'whatsapp-media' AND public.covase_is_member());

COMMIT;

-- ROLLBACK (the extra columns are harmless and left in place; deleted rows come back into view):
-- BEGIN;
-- DROP POLICY IF EXISTS whatsapp_media_read ON storage.objects;
-- DROP FUNCTION IF EXISTS public.whatsapp_delete_messages(int[]);
-- DROP FUNCTION IF EXISTS public.whatsapp_delete_chat(text);
-- DROP FUNCTION IF EXISTS public.whatsapp_restore(uuid);
-- DROP VIEW IF EXISTS public.whatsapp_conversations;
-- -- then re-run section 'view' of phase-whatsapp.sql to recreate the original view
-- COMMIT;
