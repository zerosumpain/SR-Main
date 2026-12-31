/**
 * The step queue: enqueue, claim, renew, finish.
 *
 * A step is claimed with a lease. If the process dies the lease runs out and the
 * step is claimed again, so every handler must be safe to repeat: check what is
 * already stored, then write. Nothing about a run lives in memory.
 */
import { and, eq, gte, inArray, lt, sql } from 'drizzle-orm';
import { db, type DbExecutor } from '$lib/db';
import { researchSessions, researchSteps, type ResearchStep } from '$lib/db/schema';
import { DEFAULT_LIMITS, ordFor, type ResearchLimits, type ResearchMode, type StepKind } from './types';

export const LEASE_MS = 4 * 60_000;
export const MAX_ATTEMPTS = 3;

/** A step as it is before anybody has tried it. What it spent stays on it. */
export const WAITING = { status: 'queued', attempts: 0, note: null, result: null, error: null, finishedAt: null, leaseBy: null, leaseUntil: null } as const;

export interface NewStep {
  sessionId: string | null;
  kind: StepKind;
  /** The same key in the same run is the same work, and is queued once. */
  key: string;
  round?: number;
  payload?: Record<string, unknown>;
  runAfter?: Date;
}

/**
 * Returns how many were new. With `revive`, a step that was skipped before it was
 * done is put back in the queue, in the round now asked for: otherwise its key
 * would keep that work out of the run for good.
 */
export async function enqueue(steps: NewStep[], exec: DbExecutor = db, o: { revive?: boolean } = {}): Promise<number> {
  if (!steps.length) return 0;
  // One statement may not touch a row twice.
  const each = [...new Map(steps.map((s) => [`${s.sessionId}|${s.key}`, s])).values()];
  const insert = exec
    .insert(researchSteps)
    .values(each.map((s) => ({
      sessionId: s.sessionId,
      kind: s.kind,
      key: s.key,
      round: s.round ?? 0,
      ord: ordFor(s.kind, s.round ?? 0),
      payload: s.payload ?? {},
      ...(s.runAfter ? { runAfter: s.runAfter } : {}),
    })));
  const rows = await (o.revive
    ? insert.onConflictDoUpdate({
        target: [researchSteps.sessionId, researchSteps.key],
        set: { ...WAITING, round: sql`excluded.round`, ord: sql`excluded.ord`, payload: sql`excluded.payload`, runAfter: sql`excluded.run_after` },
        setWhere: eq(researchSteps.status, 'skipped'),
      })
    : insert.onConflictDoNothing()
  ).returning({ id: researchSteps.id });
  return rows.length;
}

/**
 * Take the next step that is due, or null.
 *
 * Skipped: steps of a run that is paused, stopping or finished (unless the step
 * belongs to no round), steps behind an unfinished earlier stage, steps that have
 * had their tries (`failAbandoned` closes those), and a run that already has
 * `perRun` steps in hand. The default leaves one of the drain's three lanes for
 * the others, and the run served longest ago goes first.
 */
export async function claimStep(worker: string, opts: { perRun?: number; leaseMs?: number } = {}): Promise<ResearchStep | null> {
  const seconds = Math.ceil((opts.leaseMs ?? LEASE_MS) / 1000);
  const res = await db.execute(sql`
    WITH run AS (
      SELECT r.id,
        count(*) FILTER (WHERE b.status = 'running' AND b.lease_until >= now()) AS in_hand,
        max(b.started_at) AS served
      FROM research_session r JOIN research_step b ON b.session_id = r.id
      WHERE r.status = 'working' AND r.stop_requested_at IS NULL AND r.pause_requested_at IS NULL
      GROUP BY r.id
    ), next AS (
      SELECT s.id
      FROM research_step s
      LEFT JOIN run ON run.id = s.session_id
      WHERE ((s.status = 'queued' AND s.run_after <= now()) OR (s.status = 'running' AND s.lease_until < now() AND s.attempts < ${MAX_ATTEMPTS}))
        AND (
          s.ord IS NULL
          OR (
            run.in_hand < ${opts.perRun ?? 2}
            AND NOT EXISTS (
              SELECT 1 FROM research_step p
              WHERE p.session_id = s.session_id AND p.ord < s.ord AND p.status IN ('queued', 'running')
            )
          )
        )
      ORDER BY (s.ord IS NOT NULL), run.in_hand, run.served NULLS FIRST, s.ord, s.created_at
      LIMIT 1
      FOR UPDATE OF s SKIP LOCKED
    )
    UPDATE research_step t
    SET status = 'running', lease_by = ${worker}, lease_until = now() + (${seconds} || ' seconds')::interval,
        attempts = t.attempts + 1, started_at = now(), error = NULL
    FROM next WHERE t.id = next.id
    RETURNING t.id
  `);
  const id = (res as unknown as { rows?: Array<{ id: string }> }).rows?.[0]?.id;
  if (!id) return null;
  // Read back through drizzle: raw rows carry timestamps as strings.
  const [step] = await db.select().from(researchSteps).where(eq(researchSteps.id, id)).limit(1);
  return step ?? null;
}

const held = (step: Pick<ResearchStep, 'id'>, worker: string) =>
  and(eq(researchSteps.id, step.id), eq(researchSteps.leaseBy, worker), eq(researchSteps.status, 'running'));

/** False when the lease was lost: another worker has the step, so stop. */
export async function renewStep(step: ResearchStep, worker: string, leaseMs = LEASE_MS): Promise<boolean> {
  const rows = await db.update(researchSteps).set({ leaseUntil: new Date(Date.now() + leaseMs) }).where(held(step, worker)).returning({ id: researchSteps.id });
  return rows.length > 0;
}

export async function finishStep(
  step: ResearchStep,
  worker: string,
  done: { status: 'done' | 'skipped'; note?: string; result?: unknown },
): Promise<boolean> {
  const rows = await db
    .update(researchSteps)
    .set({ status: done.status, note: done.note ?? null, result: done.result ?? null, finishedAt: new Date(), leaseBy: null, leaseUntil: null })
    .where(held(step, worker))
    .returning({ id: researchSteps.id });
  return rows.length > 0;
}

/** Try again after a wait, or give up on this step. A step that gives up does not fail the run: `settle` decides that. */
export async function failStep(step: ResearchStep, worker: string, error: string, opts: { final?: boolean } = {}): Promise<void> {
  const last = opts.final || step.attempts >= MAX_ATTEMPTS;
  await db
    .update(researchSteps)
    .set({
      status: last ? 'failed' : 'queued',
      error: error.slice(0, 500),
      runAfter: new Date(Date.now() + 30_000 * 2 ** (step.attempts - 1)),
      finishedAt: last ? new Date() : null,
      leaseBy: null,
      leaseUntil: null,
    })
    .where(held(step, worker));
}

/**
 * Give up on steps whose worker died every time. The one that dies cannot say so
 * itself, and a page that kills its reader would otherwise kill the next one too.
 */
export async function failAbandoned(): Promise<ResearchStep[]> {
  return db
    .update(researchSteps)
    .set({ status: 'failed', error: 'The background process stopped each time this was tried.', finishedAt: new Date(), leaseBy: null, leaseUntil: null })
    .where(and(eq(researchSteps.status, 'running'), lt(researchSteps.leaseUntil, sql`now()`), gte(researchSteps.attempts, MAX_ATTEMPTS)))
    .returning();
}

/** Hand a step back unspent, for a shutdown or an allowance that has run out for the day. */
export async function releaseStep(step: ResearchStep, worker: string, runAfter = new Date()): Promise<void> {
  await db
    .update(researchSteps)
    .set({ status: 'queued', runAfter, attempts: sql`greatest(${researchSteps.attempts} - 1, 0)`, leaseBy: null, leaseUntil: null })
    .where(held(step, worker));
}

/** Drop what is still waiting, when a run is stopped. Steps in hand finish. */
export async function dropQueued(sessionId: string, exec: DbExecutor = db): Promise<void> {
  await exec
    .update(researchSteps)
    .set({ status: 'skipped', note: 'Not needed: the run was stopped', finishedAt: new Date() })
    .where(and(eq(researchSteps.sessionId, sessionId), inArray(researchSteps.status, ['queued'])));
}

export function limitsOf(row: { mode: string; limits: unknown }): ResearchLimits {
  const base = DEFAULT_LIMITS[(row.mode === 'standing' ? 'standing' : 'once') satisfies ResearchMode];
  const set = (row.limits ?? {}) as Partial<Record<keyof ResearchLimits, unknown>>;
  return Object.fromEntries(
    Object.entries(base).map(([k, v]) => {
      const own = set[k as keyof ResearchLimits];
      return [k, typeof own === 'number' && Number.isFinite(own) && own >= 0 ? own : v];
    }),
  ) as unknown as ResearchLimits;
}

/** Model calls kept back, of the run's and of the day's, so that a run which spends the rest can still write its answer. */
export const KEPT_FOR_WRITING = 6;

/**
 * Take one from the run's allowance, counted on the step that spends it. The row
 * of the run is locked while the total is read, so two steps cannot both take
 * the last one. Only `write` may take the model calls kept back.
 */
export async function reserve(step: ResearchStep, what: 'paid' | 'model'): Promise<boolean> {
  const column = what === 'paid' ? researchSteps.paidSearches : researchSteps.modelCalls;
  const set = what === 'paid' ? { paidSearches: sql`${column} + 1` } : { modelCalls: sql`${column} + 1` };
  if (!step.sessionId) {
    await db.update(researchSteps).set(set).where(eq(researchSteps.id, step.id));
    return true;
  }
  return db.transaction(async (tx) => {
    const [run] = await tx
      .select({ mode: researchSessions.mode, limits: researchSessions.limits })
      .from(researchSessions)
      .where(eq(researchSessions.id, step.sessionId!))
      .for('update');
    if (!run) return false;
    const limits = limitsOf(run);
    const [used] = await tx
      .select({
        all: sql<number>`coalesce(sum(${column}), 0)::int`,
        today: sql<number>`coalesce(sum(${column}) filter (where ${researchSteps.startedAt} >= date_trunc('day', now())), 0)::int`,
      })
      .from(researchSteps)
      .where(eq(researchSteps.sessionId, step.sessionId!));
    const [perRun, perDay] = what === 'paid' ? [limits.paidPerRun, limits.paidPerDay] : [limits.modelCallsPerRun, limits.modelCallsPerDay];
    const kept = what === 'model' && step.kind !== 'write' ? KEPT_FOR_WRITING : 0;
    if (used.all >= perRun - kept || used.today >= perDay - kept) return false;
    await tx.update(researchSteps).set(set).where(eq(researchSteps.id, step.id));
    return true;
  });
}
