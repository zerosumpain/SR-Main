-- Other Lives (2026-12-21): runtime grant for `whatsapp_life`, the season and
-- settings of the game played in a WhatsApp group. The WhatsApp worker reads it
-- on every group message; /whatsapp/lives lists and edits it.
--
-- `drizzle-kit push` creates it as the owner; a new table gets NO grant. Until
-- this is applied the game counts as off everywhere (ordinary group chat is
-- unaffected) and /whatsapp/lives says so.
--
-- Conditional on the role and table. Idempotent. Apply as the owner:
--   docker exec -i strange-rambling-app-db-1 psql -U app -d strange_rambling < this-file
-- SR-Infra's registry/runtime-tables.json must list it for main, or a later
-- runtime-grants.py run revokes it.
DO $$
DECLARE t text;
BEGIN
  IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'sr_main_runtime') THEN
    RETURN;
  END IF;
  FOREACH t IN ARRAY ARRAY['whatsapp_life'] LOOP
    IF to_regclass('public.' || t) IS NOT NULL THEN
      EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON public.%I TO sr_main_runtime', t);
    END IF;
  END LOOP;
END $$;
