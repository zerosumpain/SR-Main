-- WhatsApp group memories (2026-12-14): runtime grant for
-- `whatsapp_chat_memory`, which the WhatsApp worker reads on each group turn
-- and writes after jkai replies, and /admin/connections/whatsapp/contacts lists,
-- adds to and deletes from.
--
-- `drizzle-kit push` creates the table as the owner when this release ships;
-- a new table gets NO grant, so without this group turns run with no memories
-- and the panel 500s "permission denied".
--
--   sr_main_runtime   SELECT, INSERT, UPDATE, DELETE.
--
-- uuid primary key (gen_random_uuid), so no sequence to grant. Conditional on
-- the role and the table existing. Idempotent.
--
-- Apply as the owner after the deploy that creates the table:
--   docker exec -i strange-rambling-app-db-1 psql -U app -d strange_rambling < this-file
--
-- SR-Infra's registry/runtime-tables.json must list it for main, or a later
-- runtime-grants.py run revokes it.
DO $$
BEGIN
  IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'sr_main_runtime') THEN
    RETURN;
  END IF;
  IF to_regclass('public.whatsapp_chat_memory') IS NOT NULL THEN
    GRANT SELECT, INSERT, UPDATE, DELETE ON public.whatsapp_chat_memory TO sr_main_runtime;
  END IF;
END $$;
