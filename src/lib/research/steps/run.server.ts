/** What every step shares: the run it belongs to, doing a piece of work once, and the allowances. */
import { and, count, eq, inArray, isNotNull, like, ne, sql } from 'drizzle-orm';
import { db, type DbExecutor } from '$lib/db';
import { factEvidence, facts, researchLeads, researchSessions, researchSteps, sources, type ResearchSession, type ResearchStep } from '$lib/db/schema';
import { AllowanceSpent } from '$lib/context/research-step';
import { coerceScope, type ResearchScope } from '$lib/deepdive/scope';
import { GiveUp, type StepHandler } from '../drain.server';
import { recipeFor, type Recipe } from '../kinds';
import { enqueue, KEPT_FOR_WRITING, limitsOf, WAITING, type NewStep } from '../queue.server';
import { ordFor, type ResearchKind, type ResearchLimits } from '../types';
import { terms } from './relevance';

export interface Run {
  row: ResearchSession;
  recipe: Recipe;
  goals: string[];
  scope: ResearchScope;
  limits: ResearchLimits;
  /** The question's own words, for judging what is about it. */
  question: string[];
}

export function describeRun(row: ResearchSession): Run {
  const goals = Array.isArray(row.goals) ? (row.goals as unknown[]).filter((g): g is string => typeof g === 'string') : [];
  return {
    row,
    recipe: recipeFor(row.kind as ResearchKind),
    goals,
    scope: coerceScope(row.scope),
    limits: limitsOf(row),
    question: terms(row.topic, ...goals),
  };
}

export async function runOf(step: ResearchStep): Promise<Run> {
  const [row] = step.sessionId ? await db.select().from(researchSessions).where(eq(researchSessions.id, step.sessionId)).limit(1) : [];
  if (!row) throw new GiveUp('That research run no longer exists.');
  return describeRun(row);
}

// ---- Once ------------------------------------------------------------------

type Mark = Record<string, unknown>;
const marksOf = (step: ResearchStep) => ((step.payload as { marks?: Record<string, Mark> }).marks ??= {});

/** What an earlier attempt at this step already did under this name, or null. */
export const done = <T extends Mark>(step: ResearchStep, mark: string): T | null => (marksOf(step)[mark] as T | undefined) ?? null;

/**
 * Do some writing exactly once for this step, however often the step is tried.
 *
 * The writing and the note that it was done are one transaction, and the lease
 * is checked inside it: a worker that lost the step can write nothing. Whatever
 * `work` returns is kept on the step, so a second try need not ask a model or a
 * source again.
 */
export async function once<T extends Mark>(step: ResearchStep, mark: string, work: (tx: DbExecutor) => Promise<T> | T): Promise<T> {
  return db.transaction(async (tx) => {
    const [now] = await tx.select().from(researchSteps).where(eq(researchSteps.id, step.id)).for('update');
    if (!now || now.leaseBy !== step.leaseBy || now.status !== step.status) throw new Error('Another worker has this step');
    const earlier = done<T>(now, mark);
    if (earlier) {
      step.payload = now.payload;
      return earlier;
    }
    const out = (await work(tx)) ?? ({} as T);
    const payload = { ...(now.payload as object), marks: { ...marksOf(now), [mark]: out } };
    await tx.update(researchSteps).set({ payload }).where(eq(researchSteps.id, step.id));
    step.payload = payload;
    return out;
  });
}

// ---- Rounds ----------------------------------------------------------------

/** What follows the gathering. The queue holds each back until the stage before it is finished. */
export const restOfRound = (sessionId: string, round: number): NewStep[] =>
  (['compare', 'challenge', 'write', 'connect', 'settle'] as const).map((kind) => ({ sessionId, kind, key: `${kind}:${round}`, round }));

/** Why a run is being closed, when it is not because it is finished. */
export type Closing = 'stopped' | 'ended';

/** One last answer from what is there, and nothing more gathered. */
export const closingSteps = (sessionId: string, round: number, closing: Closing): NewStep[] =>
  (['compare', 'write', 'connect', 'settle'] as const).map((kind) => ({ sessionId, kind, key: `${kind}:${round}`, round, payload: { closing } }));

export const closingOf = (step: ResearchStep): Closing | null => {
  const c = (step.payload as { closing?: unknown }).closing;
  return c === 'stopped' || c === 'ended' ? c : null;
};

/** Marks a step left out before it was done, so that a later round can take it up. */
const DROPPED = { dropped: true };

/** Drop what the rounds of a run still have waiting. Page checks and things being made belong to no round, and stay. */
export async function skipRounds(sessionId: string, exec: DbExecutor): Promise<void> {
  await exec
    .update(researchSteps)
    .set({ status: 'skipped', note: 'Not needed any more', result: DROPPED, finishedAt: new Date(), leaseBy: null, leaseUntil: null })
    .where(and(
      eq(researchSteps.sessionId, sessionId),
      isNotNull(researchSteps.ord),
      // One whose worker died counts as waiting.
      sql`(${researchSteps.status} = 'queued' OR (${researchSteps.status} = 'running' AND ${researchSteps.leaseUntil} < now()))`,
    ));
}

/** Move the pages an earlier round never got to into this one. Its searches are left: planning asks again where that is worth it. */
export async function carryOver(sessionId: string, round: number, exec: DbExecutor): Promise<number> {
  const rows = await exec
    .update(researchSteps)
    // Reading and extracting share a place in the round.
    .set({ ...WAITING, round, ord: ordFor('read', round), runAfter: new Date() })
    .where(and(
      eq(researchSteps.sessionId, sessionId),
      inArray(researchSteps.kind, ['read', 'extract']),
      eq(researchSteps.status, 'skipped'),
      sql`${researchSteps.result} ->> 'dropped' = 'true'`,
    ))
    .returning({ id: researchSteps.id });
  return rows.length;
}

/** A question somebody asked that no round has planned for yet. */
export async function askedSince(sessionId: string, exec: DbExecutor): Promise<boolean> {
  const [lead] = await exec
    .select({ id: researchLeads.id })
    .from(researchLeads)
    .where(and(eq(researchLeads.sessionId, sessionId), eq(researchLeads.origin, 'followup'), eq(researchLeads.status, 'queued')))
    .limit(1);
  return !!lead;
}

/** Rounds planned so far, this one included. */
export async function roundsSoFar(sessionId: string, exec: DbExecutor = db): Promise<number> {
  const [r] = await exec
    .select({ n: count() })
    .from(researchSteps)
    .where(and(eq(researchSteps.sessionId, sessionId), eq(researchSteps.kind, 'plan'), sql`${researchSteps.status} <> 'skipped'`));
  return r.n;
}

// ---- Reading ---------------------------------------------------------------

export async function readsSoFar(sessionId: string, exec: DbExecutor = db): Promise<number> {
  const [r] = await exec
    .select({ n: count() })
    .from(researchSteps)
    .where(and(eq(researchSteps.sessionId, sessionId), eq(researchSteps.kind, 'read'), sql`${researchSteps.status} <> 'skipped'`));
  return r.n;
}

/** Queue these pages for reading, as far as the run's ceiling allows. The run's row is locked while the total is read. */
export async function queueReads(
  sessionId: string,
  round: number,
  sourceIds: string[],
  o: { again?: boolean } = {},
): Promise<number> {
  if (!sourceIds.length) return 0;
  return db.transaction(async (tx) => {
    const [row] = await tx.select().from(researchSessions).where(eq(researchSessions.id, sessionId)).for('update');
    if (!row) return 0;
    // The same key as a page added by hand ($lib/research/runs.server), so neither reads it twice.
    const keyOf = (id: string) => (o.again ? `read:${id}:${round}` : `read:${id}`);
    // One that was skipped was never read, so it does not count as had.
    const had = new Set(
      (await tx
        .select({ key: researchSteps.key })
        .from(researchSteps)
        .where(and(eq(researchSteps.sessionId, sessionId), inArray(researchSteps.key, sourceIds.map(keyOf)), ne(researchSteps.status, 'skipped'))))
        .map((s) => s.key),
    );
    const room = limitsOf(row).maxDocuments - (await readsSoFar(sessionId, tx));
    const fresh = [...new Set(sourceIds)].filter((id) => !had.has(keyOf(id))).slice(0, Math.max(0, room));
    return enqueue(fresh.map((id) => ({ sessionId, kind: 'read' as const, key: keyOf(id), round, payload: { sourceId: id } })), tx, { revive: true });
  });
}

// ---- Private material --------------------------------------------------------

export const isPrivate = (url: string) => url.startsWith('drive:');
export { usesPrivate } from '$lib/deepdive/private.server';

/** Findings that rest, even in part, on a file of the owner's. No step that writes a search may see them. */
export async function privateFactIds(sessionId: string): Promise<Set<string>> {
  const said = await db
    .selectDistinct({ id: factEvidence.factId })
    .from(factEvidence)
    .innerJoin(sources, eq(sources.id, factEvidence.sourceId))
    .where(and(eq(factEvidence.sessionId, sessionId), like(sources.url, 'drive:%')));
  const first = await db
    .select({ id: facts.id })
    .from(facts)
    .innerJoin(sources, eq(sources.id, facts.sourceId))
    .where(and(eq(facts.sessionId, sessionId), like(sources.url, 'drive:%')));
  return new Set([...said, ...first].map((r) => r.id));
}

// ---- Allowances --------------------------------------------------------------

export { KEPT_FOR_WRITING };

export async function modelCallsLeft(run: Run): Promise<number> {
  const [r] = await db
    .select({ used: sql<number>`coalesce(sum(${researchSteps.modelCalls}), 0)::int` })
    .from(researchSteps)
    .where(eq(researchSteps.sessionId, run.row.id));
  return run.limits.modelCallsPerRun - r.used;
}

/** Steps the rest of a round waits for. */
const GATHERS: readonly string[] = ['look', 'read', 'extract', 'challenge'];

/**
 * Wrap a step that calls a model or buys a search. Out of the whole run's
 * allowance, the step is left out: tomorrow would not help. Out of today's, a run
 * that keeps looking leaves the page for its next round, so that today's answer
 * need not wait for it; otherwise the queue puts the step back until tomorrow.
 */
export const withinAllowance = (handler: StepHandler, o: { writes?: boolean } = {}): StepHandler => async (ctx) => {
  const run = await runOf(ctx.step);
  const floor = o.writes ? 0 : KEPT_FOR_WRITING;
  const spent = { note: 'Left out: this run has used its thinking allowance', result: { outOfAllowance: true }, skipped: true };
  if ((await modelCallsLeft(run)) <= floor) {
    if (o.writes) throw new GiveUp('This run has used all of its thinking allowance.');
    return spent;
  }
  try {
    return await handler(ctx);
  } catch (err) {
    if (err instanceof AllowanceSpent && err.what === 'model calls' && (await modelCallsLeft(run)) <= floor) {
      if (o.writes) throw new GiveUp('This run has used all of its thinking allowance.');
      return spent;
    }
    if (err instanceof AllowanceSpent && err.what === 'model calls' && run.row.mode === 'standing' && GATHERS.includes(ctx.step.kind)) {
      return { note: 'Left for the next round: today\u2019s thinking allowance is used', result: DROPPED, skipped: true };
    }
    throw err;
  }
};

// ---- Taking a model at its word, carefully -------------------------------------

export const list = <T = Record<string, unknown>>(value: unknown): T[] =>
  (Array.isArray(value) ? value.filter((v) => v && typeof v === 'object') : []) as T[];
export const words = (value: unknown, max = 500): string =>
  typeof value === 'string' ? value.replace(/\u0000/g, '').replace(/\s+/g, ' ').trim().slice(0, max) : '';
export const lines = (value: unknown, max = 10, chars = 300): string[] =>
  (Array.isArray(value) ? value : []).map((v) => words(v, chars)).filter(Boolean).slice(0, max);

export const nameOf = (s: { title: string | null; url: string }) => `"${(s.title?.trim() || s.url).slice(0, 90)}"`;
export const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/** The question as every prompt states it. */
export const theQuestion = (run: Run) =>
  [`Question: ${run.row.topic}`, run.goals.length ? `What they want from it:\n${run.goals.map((g) => `- ${g}`).join('\n')}` : ''].filter(Boolean).join('\n');

/** The unfinished steps of a run's rounds that somebody is holding now. */
export const inHand = (sessionId: string) =>
  and(eq(researchSteps.sessionId, sessionId), isNotNull(researchSteps.ord), eq(researchSteps.status, 'running'), sql`${researchSteps.leaseUntil} >= now()`);
