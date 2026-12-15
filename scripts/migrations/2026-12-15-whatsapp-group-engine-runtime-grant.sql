-- WhatsApp group engine (2026-12-15): runtime grants for the engine's own
-- tables. The WhatsApp worker reads and writes them on every group message and
-- scheduler pass; /admin/connections/whatsapp/contacts lists and edits them.
--
--   whatsapp_group_message    transcript
--   whatsapp_group_episode    diary
--   whatsapp_group_agreement  agreements
--   whatsapp_group_nudge      unprompted-message log
--
-- `drizzle-kit push` creates them as the owner when this release ships; a new
-- table gets NO grant, so without this every group message fails to record
-- ("permission denied") and the panel 500s.
--
--   sr_main_runtime   SELECT, INSERT, UPDATE, DELETE.
--
-- uuid primary keys (gen_random_uuid), so no sequences. Conditional on the role
-- and each table existing. Idempotent.
--
-- Apply as the owner after the deploy that creates the tables:
--   docker exec -i strange-rambling-app-db-1 psql -U app -d strange_rambling < this-file
--
-- SR-Infra's registry/runtime-tables.json must list them for main, or a later
-- runtime-grants.py run revokes them.
DO $$
DECLARE t text;
BEGIN
  IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'sr_main_runtime') THEN
    RETURN;
  END IF;
  FOREACH t IN ARRAY ARRAY['whatsapp_group_message', 'whatsapp_group_episode', 'whatsapp_group_agreement', 'whatsapp_group_nudge'] LOOP
    IF to_regclass('public.' || t) IS NOT NULL THEN
      EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON public.%I TO sr_main_runtime', t);
    END IF;
  END LOOP;
END $$;
