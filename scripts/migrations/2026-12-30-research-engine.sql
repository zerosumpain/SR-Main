-- The research step engine: runs that survive a restart, pages kept once, findings
-- tied to the words that support them (2026-12-30).
--
-- SR-Main reads and writes all of it and declares it in src/lib/db/schema.ts.
-- Applied by hand, before the build that uses it, for the reasons set out in
-- 2026-10-28-jkai-durable-turns.sql. The DDL matches the declaration, so the next
-- push finds nothing to do. SR-Infra's registry/runtime-tables.json lists the new
-- tables under "main" and must merge WITH this.
--
-- Only adds: no column or row that exists is changed. Idempotent: safe to run twice.

BEGIN;

ALTER TABLE public.research_session
  ADD COLUMN IF NOT EXISTS engine text NOT NULL DEFAULT 'classic',
  ADD COLUMN IF NOT EXISTS kind text NOT NULL DEFAULT 'knowledge',
  ADD COLUMN IF NOT EXISTS mode text NOT NULL DEFAULT 'once',
  ADD COLUMN IF NOT EXISTS round integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS stop_requested_at timestamptz,
  ADD COLUMN IF NOT EXISTS pause_requested_at timestamptz,
  ADD COLUMN IF NOT EXISTS next_round_at timestamptz,
  ADD COLUMN IF NOT EXISTS ends_at timestamptz,
  ADD COLUMN IF NOT EXISTS cadence_hours integer,
  ADD COLUMN IF NOT EXISTS limits jsonb,
  ADD COLUMN IF NOT EXISTS drive_folder text,
  ADD COLUMN IF NOT EXISTS conversation_id text,
  ADD COLUMN IF NOT EXISTS seen_at timestamptz;

ALTER TABLE public.source
  ADD COLUMN IF NOT EXISTS document_id text,
  ADD COLUMN IF NOT EXISTS number integer,
  ADD COLUMN IF NOT EXISTS added_by text NOT NULL DEFAULT 'search',
  ADD COLUMN IF NOT EXISTS read_state text NOT NULL DEFAULT 'found';

ALTER TABLE public.fact
  ADD COLUMN IF NOT EXISTS standing text,
  ADD COLUMN IF NOT EXISTS round integer,
  ADD COLUMN IF NOT EXISTS dismissed_at timestamptz;

CREATE TABLE IF NOT EXISTS public.fact_evidence (
    id text DEFAULT (gen_random_uuid())::text NOT NULL,
    session_id text NOT NULL,
    fact_id text NOT NULL,
    source_id text NOT NULL,
    stance text DEFAULT 'supports'::text NOT NULL,
    quote text NOT NULL,
    char_start integer,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE IF NOT EXISTS public.research_artefact (
    id text DEFAULT (gen_random_uuid())::text NOT NULL,
    session_id text,
    principal_id text DEFAULT 'owner'::text NOT NULL,
    kind text NOT NULL,
    title text NOT NULL,
    status text DEFAULT 'queued'::text NOT NULL,
    inputs jsonb DEFAULT '{}'::jsonb NOT NULL,
    content jsonb,
    external_ref text,
    href text,
    drive_file_id text,
    cost_usd double precision,
    error text,
    stale_at timestamp with time zone,
    stale_reason text,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE IF NOT EXISTS public.research_check (
    id text DEFAULT (gen_random_uuid())::text NOT NULL,
    principal_id text DEFAULT 'owner'::text NOT NULL,
    session_id text,
    claim text NOT NULL,
    claim_key text NOT NULL,
    status text DEFAULT 'queued'::text NOT NULL,
    verdict text,
    summary text,
    evidence jsonb DEFAULT '[]'::jsonb NOT NULL,
    asked_from text DEFAULT 'page'::text NOT NULL,
    error text,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    checked_at timestamp with time zone
);

CREATE TABLE IF NOT EXISTS public.research_document (
    id text DEFAULT (gen_random_uuid())::text NOT NULL,
    key text NOT NULL,
    url text NOT NULL,
    title text,
    publisher text,
    kind text DEFAULT 'page'::text NOT NULL,
    author text,
    published_at timestamp with time zone,
    licence text,
    text text,
    content_hash text,
    etag text,
    last_modified text,
    fetch_state text DEFAULT 'unread'::text NOT NULL,
    fetched_by text,
    fetched_at timestamp with time zone,
    fetch_error text,
    drive_file_id text,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE IF NOT EXISTS public.research_document_version (
    id text DEFAULT (gen_random_uuid())::text NOT NULL,
    document_id text NOT NULL,
    text text NOT NULL,
    content_hash text NOT NULL,
    changes jsonb DEFAULT '[]'::jsonb NOT NULL,
    summary text,
    taken_at timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE IF NOT EXISTS public.research_link (
    id text DEFAULT (gen_random_uuid())::text NOT NULL,
    session_id text NOT NULL,
    to_kind text NOT NULL,
    to_ref text NOT NULL,
    title text NOT NULL,
    href text,
    reason text NOT NULL,
    how text NOT NULL,
    score double precision DEFAULT 0 NOT NULL,
    dismissed_at timestamp with time zone,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE IF NOT EXISTS public.research_step (
    id text DEFAULT (gen_random_uuid())::text NOT NULL,
    session_id text,
    kind text NOT NULL,
    key text NOT NULL,
    round integer DEFAULT 0 NOT NULL,
    ord integer,
    payload jsonb DEFAULT '{}'::jsonb NOT NULL,
    status text DEFAULT 'queued'::text NOT NULL,
    run_after timestamp with time zone DEFAULT now() NOT NULL,
    lease_by text,
    lease_until timestamp with time zone,
    attempts integer DEFAULT 0 NOT NULL,
    paid_searches integer DEFAULT 0 NOT NULL,
    model_calls integer DEFAULT 0 NOT NULL,
    note text,
    result jsonb,
    error text,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    started_at timestamp with time zone,
    finished_at timestamp with time zone
);

CREATE TABLE IF NOT EXISTS public.research_update (
    id text DEFAULT (gen_random_uuid())::text NOT NULL,
    session_id text NOT NULL,
    kind text NOT NULL,
    headline text NOT NULL,
    body text,
    fact_ids jsonb DEFAULT '[]'::jsonb NOT NULL,
    source_ids jsonb DEFAULT '[]'::jsonb NOT NULL,
    material boolean DEFAULT false NOT NULL,
    told_at timestamp with time zone,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE IF NOT EXISTS public.research_watch (
    id text DEFAULT (gen_random_uuid())::text NOT NULL,
    document_id text NOT NULL,
    session_id text,
    principal_id text DEFAULT 'owner'::text NOT NULL,
    status text DEFAULT 'on'::text NOT NULL,
    important boolean DEFAULT false NOT NULL,
    every_hours integer DEFAULT 24 NOT NULL,
    next_check_at timestamp with time zone DEFAULT now() NOT NULL,
    last_checked_at timestamp with time zone,
    last_changed_at timestamp with time zone,
    pending_hash text,
    unchanged_checks integer DEFAULT 0 NOT NULL,
    failed_checks integer DEFAULT 0 NOT NULL,
    last_error text,
    ends_at timestamp with time zone,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);

DO $$ BEGIN
  IF NOT EXISTS (SELECT FROM pg_constraint WHERE conname = 'fact_evidence_pkey') THEN
    ALTER TABLE ONLY public.fact_evidence ADD CONSTRAINT fact_evidence_pkey PRIMARY KEY (id);
  END IF;
END $$;
DO $$ BEGIN
  IF NOT EXISTS (SELECT FROM pg_constraint WHERE conname = 'research_artefact_pkey') THEN
    ALTER TABLE ONLY public.research_artefact ADD CONSTRAINT research_artefact_pkey PRIMARY KEY (id);
  END IF;
END $$;
DO $$ BEGIN
  IF NOT EXISTS (SELECT FROM pg_constraint WHERE conname = 'research_check_pkey') THEN
    ALTER TABLE ONLY public.research_check ADD CONSTRAINT research_check_pkey PRIMARY KEY (id);
  END IF;
END $$;
DO $$ BEGIN
  IF NOT EXISTS (SELECT FROM pg_constraint WHERE conname = 'research_document_key_unique') THEN
    ALTER TABLE ONLY public.research_document ADD CONSTRAINT research_document_key_unique UNIQUE (key);
  END IF;
END $$;
DO $$ BEGIN
  IF NOT EXISTS (SELECT FROM pg_constraint WHERE conname = 'research_document_pkey') THEN
    ALTER TABLE ONLY public.research_document ADD CONSTRAINT research_document_pkey PRIMARY KEY (id);
  END IF;
END $$;
DO $$ BEGIN
  IF NOT EXISTS (SELECT FROM pg_constraint WHERE conname = 'research_document_version_pkey') THEN
    ALTER TABLE ONLY public.research_document_version ADD CONSTRAINT research_document_version_pkey PRIMARY KEY (id);
  END IF;
END $$;
DO $$ BEGIN
  IF NOT EXISTS (SELECT FROM pg_constraint WHERE conname = 'research_link_pkey') THEN
    ALTER TABLE ONLY public.research_link ADD CONSTRAINT research_link_pkey PRIMARY KEY (id);
  END IF;
END $$;
DO $$ BEGIN
  IF NOT EXISTS (SELECT FROM pg_constraint WHERE conname = 'research_step_pkey') THEN
    ALTER TABLE ONLY public.research_step ADD CONSTRAINT research_step_pkey PRIMARY KEY (id);
  END IF;
END $$;
DO $$ BEGIN
  IF NOT EXISTS (SELECT FROM pg_constraint WHERE conname = 'research_update_pkey') THEN
    ALTER TABLE ONLY public.research_update ADD CONSTRAINT research_update_pkey PRIMARY KEY (id);
  END IF;
END $$;
DO $$ BEGIN
  IF NOT EXISTS (SELECT FROM pg_constraint WHERE conname = 'research_watch_pkey') THEN
    ALTER TABLE ONLY public.research_watch ADD CONSTRAINT research_watch_pkey PRIMARY KEY (id);
  END IF;
END $$;
DO $$ BEGIN
  IF NOT EXISTS (SELECT FROM pg_constraint WHERE conname = 'fact_evidence_fact_id_fact_id_fk') THEN
    ALTER TABLE ONLY public.fact_evidence ADD CONSTRAINT fact_evidence_fact_id_fact_id_fk FOREIGN KEY (fact_id) REFERENCES public.fact(id) ON DELETE CASCADE;
  END IF;
END $$;
DO $$ BEGIN
  IF NOT EXISTS (SELECT FROM pg_constraint WHERE conname = 'fact_evidence_session_id_research_session_id_fk') THEN
    ALTER TABLE ONLY public.fact_evidence ADD CONSTRAINT fact_evidence_session_id_research_session_id_fk FOREIGN KEY (session_id) REFERENCES public.research_session(id) ON DELETE CASCADE;
  END IF;
END $$;
DO $$ BEGIN
  IF NOT EXISTS (SELECT FROM pg_constraint WHERE conname = 'fact_evidence_source_id_source_id_fk') THEN
    ALTER TABLE ONLY public.fact_evidence ADD CONSTRAINT fact_evidence_source_id_source_id_fk FOREIGN KEY (source_id) REFERENCES public.source(id) ON DELETE CASCADE;
  END IF;
END $$;
DO $$ BEGIN
  IF NOT EXISTS (SELECT FROM pg_constraint WHERE conname = 'research_artefact_session_id_research_session_id_fk') THEN
    ALTER TABLE ONLY public.research_artefact ADD CONSTRAINT research_artefact_session_id_research_session_id_fk FOREIGN KEY (session_id) REFERENCES public.research_session(id) ON DELETE CASCADE;
  END IF;
END $$;
DO $$ BEGIN
  IF NOT EXISTS (SELECT FROM pg_constraint WHERE conname = 'research_check_session_id_research_session_id_fk') THEN
    ALTER TABLE ONLY public.research_check ADD CONSTRAINT research_check_session_id_research_session_id_fk FOREIGN KEY (session_id) REFERENCES public.research_session(id) ON DELETE SET NULL;
  END IF;
END $$;
DO $$ BEGIN
  IF NOT EXISTS (SELECT FROM pg_constraint WHERE conname = 'research_document_version_document_id_research_document_id_fk') THEN
    ALTER TABLE ONLY public.research_document_version ADD CONSTRAINT research_document_version_document_id_research_document_id_fk FOREIGN KEY (document_id) REFERENCES public.research_document(id) ON DELETE CASCADE;
  END IF;
END $$;
DO $$ BEGIN
  IF NOT EXISTS (SELECT FROM pg_constraint WHERE conname = 'research_link_session_id_research_session_id_fk') THEN
    ALTER TABLE ONLY public.research_link ADD CONSTRAINT research_link_session_id_research_session_id_fk FOREIGN KEY (session_id) REFERENCES public.research_session(id) ON DELETE CASCADE;
  END IF;
END $$;
DO $$ BEGIN
  IF NOT EXISTS (SELECT FROM pg_constraint WHERE conname = 'research_step_session_id_research_session_id_fk') THEN
    ALTER TABLE ONLY public.research_step ADD CONSTRAINT research_step_session_id_research_session_id_fk FOREIGN KEY (session_id) REFERENCES public.research_session(id) ON DELETE CASCADE;
  END IF;
END $$;
DO $$ BEGIN
  IF NOT EXISTS (SELECT FROM pg_constraint WHERE conname = 'research_update_session_id_research_session_id_fk') THEN
    ALTER TABLE ONLY public.research_update ADD CONSTRAINT research_update_session_id_research_session_id_fk FOREIGN KEY (session_id) REFERENCES public.research_session(id) ON DELETE CASCADE;
  END IF;
END $$;
DO $$ BEGIN
  IF NOT EXISTS (SELECT FROM pg_constraint WHERE conname = 'research_watch_document_id_research_document_id_fk') THEN
    ALTER TABLE ONLY public.research_watch ADD CONSTRAINT research_watch_document_id_research_document_id_fk FOREIGN KEY (document_id) REFERENCES public.research_document(id) ON DELETE CASCADE;
  END IF;
END $$;
DO $$ BEGIN
  IF NOT EXISTS (SELECT FROM pg_constraint WHERE conname = 'research_watch_session_id_research_session_id_fk') THEN
    ALTER TABLE ONLY public.research_watch ADD CONSTRAINT research_watch_session_id_research_session_id_fk FOREIGN KEY (session_id) REFERENCES public.research_session(id) ON DELETE CASCADE;
  END IF;
END $$;

CREATE UNIQUE INDEX IF NOT EXISTS fact_evidence_once_idx ON public.fact_evidence USING btree (fact_id, source_id, stance);
CREATE INDEX IF NOT EXISTS fact_evidence_session_idx ON public.fact_evidence USING btree (session_id);
CREATE INDEX IF NOT EXISTS fact_evidence_source_idx ON public.fact_evidence USING btree (source_id);
CREATE INDEX IF NOT EXISTS research_artefact_session_idx ON public.research_artefact USING btree (session_id, created_at);
CREATE INDEX IF NOT EXISTS research_check_claim_idx ON public.research_check USING btree (principal_id, claim_key);
CREATE INDEX IF NOT EXISTS research_document_hash_idx ON public.research_document USING btree (content_hash);
CREATE INDEX IF NOT EXISTS research_document_version_doc_idx ON public.research_document_version USING btree (document_id, taken_at);
CREATE UNIQUE INDEX IF NOT EXISTS research_link_once_idx ON public.research_link USING btree (session_id, to_kind, to_ref);
CREATE INDEX IF NOT EXISTS research_link_to_idx ON public.research_link USING btree (to_kind, to_ref);
CREATE INDEX IF NOT EXISTS research_step_due_idx ON public.research_step USING btree (status, run_after);
CREATE UNIQUE INDEX IF NOT EXISTS research_step_key_idx ON public.research_step USING btree (session_id, key);
CREATE INDEX IF NOT EXISTS research_step_session_idx ON public.research_step USING btree (session_id, status, ord);
CREATE INDEX IF NOT EXISTS research_update_session_idx ON public.research_update USING btree (session_id, created_at);
CREATE INDEX IF NOT EXISTS research_watch_document_idx ON public.research_watch USING btree (document_id);
CREATE INDEX IF NOT EXISTS research_watch_due_idx ON public.research_watch USING btree (status, next_check_at);
CREATE INDEX IF NOT EXISTS research_watch_session_idx ON public.research_watch USING btree (session_id);
CREATE INDEX IF NOT EXISTS source_session_idx ON public.source USING btree (session_id);
CREATE INDEX IF NOT EXISTS source_document_idx ON public.source USING btree (document_id);
CREATE UNIQUE INDEX IF NOT EXISTS source_session_document_idx ON public.source USING btree (session_id, document_id) WHERE (document_id IS NOT NULL);
CREATE INDEX IF NOT EXISTS fact_session_idx ON public.fact USING btree (session_id);
CREATE INDEX IF NOT EXISTS fact_source_idx ON public.fact USING btree (source_id);

-- Conditional on the role existing, so the script also runs on a database without it.
DO $$ BEGIN
  IF EXISTS (SELECT FROM pg_roles WHERE rolname = 'sr_main_runtime') THEN
    GRANT SELECT, INSERT, UPDATE, DELETE ON
      public.fact_evidence,
      public.research_artefact,
      public.research_check,
      public.research_document,
      public.research_document_version,
      public.research_link,
      public.research_step,
      public.research_update,
      public.research_watch
    TO sr_main_runtime;
  ELSE
    RAISE NOTICE 'role sr_main_runtime does not exist here: no grant';
  END IF;
END $$;

COMMIT;
