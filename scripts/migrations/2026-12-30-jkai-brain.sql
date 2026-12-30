-- jkai's ambitions, plans, acts and runs (2026-12-30).
--
-- SR-Main owns, declares and writes all six (src/lib/db/schema.ts, src/lib/brain).
-- Created HERE, by hand, and NOT by drizzle push, for the reasons set out in
-- 2026-10-28-jkai-durable-turns.sql. The DDL is what drizzle prints for the
-- declaration, so the next push finds nothing to do.
--
-- SR-Jkai-Core reads through Main's route and has no need of these tables,
-- except jkai_run: its background thinking writes its own runs. SR-Infra's
-- registry/runtime-tables.json must list them and merge WITH this.
--
-- Only adds. Apply as the schema owner, BEFORE the Main release that uses it:
--   docker exec -i strange-rambling-app-db-1 psql -U app -d strange_rambling -v ON_ERROR_STOP=1 < this-file
-- Idempotent: safe to run twice.

BEGIN;

CREATE TABLE IF NOT EXISTS "jkai_ambition" (
	"id" text PRIMARY KEY NOT NULL,
	"principal_id" text DEFAULT 'owner' NOT NULL,
	"words" text NOT NULL,
	"state" text DEFAULT 'active' NOT NULL,
	"ground" text NOT NULL,
	"under" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"may" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"conversation_id" text,
	"every_hours" integer DEFAULT 24 NOT NULL,
	"last_look_at" timestamp with time zone,
	"next_look_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"ended_at" timestamp with time zone
);

CREATE TABLE IF NOT EXISTS "jkai_ambition_log" (
	"id" bigserial PRIMARY KEY NOT NULL,
	"ambition_id" text NOT NULL,
	"at" timestamp with time zone DEFAULT now() NOT NULL,
	"kind" text NOT NULL,
	"text" text NOT NULL,
	"ref" jsonb
);

CREATE TABLE IF NOT EXISTS "jkai_plan" (
	"id" text PRIMARY KEY NOT NULL,
	"principal_id" text DEFAULT 'owner' NOT NULL,
	"ambition_id" text,
	"origin" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"title" text NOT NULL,
	"why" text NOT NULL,
	"state" text DEFAULT 'offered' NOT NULL,
	"detail" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"generation" integer DEFAULT 1 NOT NULL,
	"spec_hash" text NOT NULL,
	"approved_at" timestamp with time zone,
	"approval" jsonb,
	"expires_at" timestamp with time zone,
	"last_error" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"ended_at" timestamp with time zone
);

CREATE TABLE IF NOT EXISTS "jkai_plan_step" (
	"id" text PRIMARY KEY NOT NULL,
	"plan_id" text NOT NULL,
	"seq" integer NOT NULL,
	"kind" text NOT NULL,
	"title" text NOT NULL,
	"detail" text,
	"tool" text,
	"args" jsonb,
	"args_hash" text,
	"limits" jsonb,
	"serious" text,
	"max_uses" integer DEFAULT 1 NOT NULL,
	"used" integer DEFAULT 0 NOT NULL,
	"state" text DEFAULT 'todo' NOT NULL,
	"attempts" integer DEFAULT 0 NOT NULL,
	"run_after" timestamp with time zone,
	"wait_for" jsonb,
	"lease_by" text,
	"lease_until" timestamp with time zone,
	"result" jsonb,
	"proof" text,
	"started_at" timestamp with time zone,
	"ended_at" timestamp with time zone
);

CREATE TABLE IF NOT EXISTS "jkai_act" (
	"id" bigserial PRIMARY KEY NOT NULL,
	"at" timestamp with time zone DEFAULT now() NOT NULL,
	"tool" text NOT NULL,
	"effect" text NOT NULL,
	"via" text NOT NULL,
	"purpose" text,
	"attended" boolean DEFAULT false NOT NULL,
	"principal_id" text DEFAULT 'owner' NOT NULL,
	"ambition_id" text,
	"plan_id" text,
	"step_id" text,
	"conversation_id" text,
	"job_id" text,
	"args" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"state" text DEFAULT 'started' NOT NULL,
	"said" text,
	"undo" jsonb,
	"undone_at" timestamp with time zone,
	"ended_at" timestamp with time zone
);

CREATE TABLE IF NOT EXISTS "jkai_run" (
	"id" text PRIMARY KEY NOT NULL,
	"process" text NOT NULL,
	"station" text NOT NULL,
	"ambition_id" text,
	"plan_id" text,
	"trigger" text DEFAULT 'clock' NOT NULL,
	"state" text DEFAULT 'running' NOT NULL,
	"title" text NOT NULL,
	"detail" text,
	"step_no" integer,
	"steps" integer,
	"alive_until" timestamp with time zone,
	"made" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"href" text,
	"error" text,
	"started_at" timestamp with time zone DEFAULT now() NOT NULL,
	"ended_at" timestamp with time zone
);

ALTER TABLE "daydream_thoughts" ADD COLUMN IF NOT EXISTS "ambition_id" text;

DO $$ BEGIN
  IF NOT EXISTS (SELECT FROM pg_constraint WHERE conname = 'jkai_ambition_conversation_id_jkai_conversations_id_fk') THEN
    ALTER TABLE "jkai_ambition" ADD CONSTRAINT "jkai_ambition_conversation_id_jkai_conversations_id_fk" FOREIGN KEY ("conversation_id") REFERENCES "public"."jkai_conversations"("id") ON DELETE set null ON UPDATE no action;
  END IF;
END $$;
DO $$ BEGIN
  IF NOT EXISTS (SELECT FROM pg_constraint WHERE conname = 'jkai_ambition_log_ambition_id_jkai_ambition_id_fk') THEN
    ALTER TABLE "jkai_ambition_log" ADD CONSTRAINT "jkai_ambition_log_ambition_id_jkai_ambition_id_fk" FOREIGN KEY ("ambition_id") REFERENCES "public"."jkai_ambition"("id") ON DELETE cascade ON UPDATE no action;
  END IF;
END $$;
DO $$ BEGIN
  IF NOT EXISTS (SELECT FROM pg_constraint WHERE conname = 'jkai_plan_ambition_id_jkai_ambition_id_fk') THEN
    ALTER TABLE "jkai_plan" ADD CONSTRAINT "jkai_plan_ambition_id_jkai_ambition_id_fk" FOREIGN KEY ("ambition_id") REFERENCES "public"."jkai_ambition"("id") ON DELETE set null ON UPDATE no action;
  END IF;
END $$;
DO $$ BEGIN
  IF NOT EXISTS (SELECT FROM pg_constraint WHERE conname = 'jkai_plan_step_plan_id_jkai_plan_id_fk') THEN
    ALTER TABLE "jkai_plan_step" ADD CONSTRAINT "jkai_plan_step_plan_id_jkai_plan_id_fk" FOREIGN KEY ("plan_id") REFERENCES "public"."jkai_plan"("id") ON DELETE cascade ON UPDATE no action;
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS "jkai_act_at_idx" ON "jkai_act" USING btree ("at");
CREATE INDEX IF NOT EXISTS "jkai_act_plan_idx" ON "jkai_act" USING btree ("plan_id");
CREATE INDEX IF NOT EXISTS "jkai_act_ambition_idx" ON "jkai_act" USING btree ("ambition_id","at");
CREATE INDEX IF NOT EXISTS "jkai_ambition_due_idx" ON "jkai_ambition" USING btree ("state","next_look_at");
CREATE INDEX IF NOT EXISTS "jkai_ambition_log_idx" ON "jkai_ambition_log" USING btree ("ambition_id","at");
CREATE INDEX IF NOT EXISTS "jkai_plan_state_idx" ON "jkai_plan" USING btree ("state","created_at");
CREATE INDEX IF NOT EXISTS "jkai_plan_ambition_idx" ON "jkai_plan" USING btree ("ambition_id");
CREATE UNIQUE INDEX IF NOT EXISTS "jkai_plan_step_seq_idx" ON "jkai_plan_step" USING btree ("plan_id","seq");
CREATE INDEX IF NOT EXISTS "jkai_plan_step_due_idx" ON "jkai_plan_step" USING btree ("state","run_after");
CREATE INDEX IF NOT EXISTS "jkai_run_started_idx" ON "jkai_run" USING btree ("started_at");
CREATE INDEX IF NOT EXISTS "jkai_run_state_idx" ON "jkai_run" USING btree ("state");
CREATE INDEX IF NOT EXISTS "jkai_run_ambition_idx" ON "jkai_run" USING btree ("ambition_id","started_at");

DO $$ BEGIN
  IF EXISTS (SELECT FROM pg_roles WHERE rolname = 'sr_main_runtime') THEN
    GRANT SELECT, INSERT, UPDATE, DELETE ON public.jkai_ambition, public.jkai_ambition_log, public.jkai_plan, public.jkai_plan_step, public.jkai_act, public.jkai_run TO sr_main_runtime;
    GRANT USAGE, SELECT ON SEQUENCE public.jkai_ambition_log_id_seq, public.jkai_act_id_seq TO sr_main_runtime;
  ELSE
    RAISE NOTICE 'role sr_main_runtime does not exist here: no grant';
  END IF;
END $$;
DO $$ BEGIN
  IF EXISTS (SELECT FROM pg_roles WHERE rolname = 'sr_core_runtime') THEN
    GRANT SELECT, INSERT, UPDATE ON public.jkai_run TO sr_core_runtime;
  ELSE
    RAISE NOTICE 'role sr_core_runtime does not exist here: no grant';
  END IF;
END $$;

COMMIT;
