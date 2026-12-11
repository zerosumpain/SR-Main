-- The share ledger (2026-12-11): runtime grants for `share_open`, the log of
-- every open of every kind of share link that /admin/access/shares reads.
--
-- `drizzle-kit push` creates the table (and the new `token_sealed` /
-- `share_token_sealed` columns on project_share, file_share_token,
-- activity_share_token, research_session and route_session) as the owner when
-- this release ships. The columns ride on the existing table grants; a new
-- table gets NO grant, and without this every open is "permission denied"
-- (logged at most once a minute by $lib/shares/opens, never shown to the
-- visitor; the link still opens) and the ledger lists links with no opens.
--
--   sr_main_runtime    SELECT, INSERT: project, research and live-walk opens;
--                      the ledger page reads every row.
--   sr_drive_runtime   SELECT, INSERT: file-link downloads. SELECT is for the
--   sr_health_runtime  per-link row cap, which counts before it inserts.
--   sr_core_runtime    (Health: activity links. Core: chat links.)
--
-- No UPDATE or DELETE: rows are only ever added. Text primary key, so no
-- sequence to grant. Conditional on each role and the table existing, so it
-- runs on any database. Idempotent.
--
-- Apply as the owner after the deploy that creates the table:
--   docker exec -i strange-rambling-app-db-1 psql -U app -d strange_rambling < this-file
--
-- SR-Infra's registry/runtime-tables.json must list "share_open" for main,
-- drive, health and core and merge WITH this release: runtime-grants.py
-- revokes every table it does not list, so a later run would undo this.
DO $$
DECLARE
  r text;
BEGIN
  IF to_regclass('public.share_open') IS NULL THEN
    RETURN;
  END IF;
  FOREACH r IN ARRAY ARRAY['sr_main_runtime', 'sr_drive_runtime', 'sr_health_runtime', 'sr_core_runtime'] LOOP
    IF EXISTS (SELECT FROM pg_roles WHERE rolname = r) THEN
      EXECUTE format('GRANT SELECT, INSERT ON public.share_open TO %I', r);
    END IF;
  END LOOP;
END $$;
