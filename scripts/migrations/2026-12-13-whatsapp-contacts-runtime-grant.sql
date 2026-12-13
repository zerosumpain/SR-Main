-- WhatsApp contacts panel (2026-12-13): runtime grants for `whatsapp_contact`
-- and `whatsapp_group`, which /admin/connections/whatsapp/contacts edits and
-- the WhatsApp worker reads on every inbound message (and inserts into when it
-- sees a new group or group member).
--
-- `drizzle-kit push` creates both tables as the owner when this release ships;
-- a new table gets NO grant, so without this the panel 500s "permission denied"
-- and the worker's admit check fails closed (only the owner's DMs answered).
--
--   sr_main_runtime   SELECT, INSERT, UPDATE, DELETE: the panel edits and
--                     removes rows; the worker inserts and updates seen-at.
--
-- Text primary keys, so no sequence to grant. Conditional on the role and the
-- tables existing, so it runs on any database. Idempotent.
--
-- Apply as the owner after the deploy that creates the tables:
--   docker exec -i strange-rambling-app-db-1 psql -U app -d strange_rambling < this-file
--
-- SR-Infra's registry/runtime-tables.json must list both for main, or a later
-- runtime-grants.py run revokes them.
DO $$
DECLARE
  t text;
BEGIN
  IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'sr_main_runtime') THEN
    RETURN;
  END IF;
  FOREACH t IN ARRAY ARRAY['whatsapp_contact', 'whatsapp_group'] LOOP
    IF to_regclass('public.' || t) IS NOT NULL THEN
      EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON public.%I TO sr_main_runtime', t);
    END IF;
  END LOOP;
END $$;
