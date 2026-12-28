-- jkai thinking something through in the background (2026-12-25).
--
-- SR-Jkai-Core reads and writes this table; SR-Main declares it in
-- src/lib/db/schema.ts (jkaiThink) because Main is the schema executor. It is
-- created HERE, by hand, and NOT by drizzle push, for the reasons set out in
-- 2026-10-28-jkai-durable-turns.sql. The DDL matches the declaration, so the
-- next push finds nothing to do.
--
-- Only Core's runtime gets a GRANT: Main never reads it, and deleting a thread
-- cascades here with the table owner's rights. SR-Infra's
-- registry/runtime-tables.json lists it under "core" and must merge WITH this,
-- or a later full render would undo the grant.
--
-- Apply as the schema owner, BEFORE the Core build that uses it:
--   docker exec -i strange-rambling-app-db-1 psql -U app -d strange_rambling -v ON_ERROR_STOP=1 < this-file
-- Idempotent: safe to run twice.

BEGIN;

CREATE TABLE IF NOT EXISTS "jkai_think" (
	"id" text PRIMARY KEY NOT NULL,
	"conversation_id" text NOT NULL,
	"status" text DEFAULT 'queued' NOT NULL,
	"state" jsonb NOT NULL,
	"notes" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"lease_by" text,
	"lease_until" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);

DO $$ BEGIN
  IF NOT EXISTS (SELECT FROM pg_constraint WHERE conname = 'jkai_think_conversation_id_jkai_conversations_id_fk') THEN
    ALTER TABLE "jkai_think" ADD CONSTRAINT "jkai_think_conversation_id_jkai_conversations_id_fk" FOREIGN KEY ("conversation_id") REFERENCES "public"."jkai_conversations"("id") ON DELETE cascade ON UPDATE no action;
  END IF;
END $$;

-- One at a time in a thread.
CREATE UNIQUE INDEX IF NOT EXISTS "jkai_think_active_idx" ON "jkai_think" USING btree ("conversation_id") WHERE status in ('queued', 'running', 'waiting');
CREATE INDEX IF NOT EXISTS "jkai_think_status_idx" ON "jkai_think" USING btree ("status","created_at");

-- Core's runtime, narrowly. Conditional on the role existing, so the script
-- also runs on a database without it.
DO $$ BEGIN
  IF EXISTS (SELECT FROM pg_roles WHERE rolname = 'sr_core_runtime') THEN
    GRANT SELECT, INSERT, UPDATE, DELETE ON public.jkai_think TO sr_core_runtime;
  ELSE
    RAISE NOTICE 'role sr_core_runtime does not exist here: no grant';
  END IF;
END $$;

COMMIT;
