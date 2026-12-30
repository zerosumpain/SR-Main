/**
 * Look after runs between steps: honour a stop or a pause somebody asked for,
 * start the rounds that are due, close the runs whose time is up, and pick up a
 * run that has nothing left to do and was never settled.
 */
import { and, eq, inArray, isNotNull, isNull, lte, sql } from 'drizzle-orm';
import { db, type DbExecutor } from '$lib/db';
import { facts, researchArtefacts, researchChecks, researchSessions, researchSteps, researchUpdates, sources, type ResearchSession } from '$lib/db/schema';
import { enqueue, failAbandoned } from '../queue.server';
import { newRound, wakeRestingRuns } from '../runs.server';
import { LIVE_STATUSES } from '../types';
import { closingSteps, inHand, skipRounds, type Closing } from './run.server';

const HOUR = 60 * 60_000;

export interface Tended { paused: number; closing: number; woken: number; rescued: number }

const finish = async (tx: DbExecutor, id: string, status: string, why: string | null, headline: string) => {
  await skipRounds(id, tx);
  await tx
    .update(researchSessions)
    .set({ status, completedAt: new Date(), nextRoundAt: null, stopRequestedAt: null, pauseRequestedAt: null, errorMessage: why })
    .where(eq(researchSessions.id, id));
  await tx.insert(researchUpdates).values({ sessionId: id, kind: 'note', headline, body: why });
};

/** The steps of a run's rounds, and whether one is being done now. */
async function stepsOf(tx: DbExecutor, id: string) {
  const [busy] = await tx.select({ id: researchSteps.id }).from(researchSteps).where(inHand(id)).limit(1);
  const [n] = await tx
    .select({
      top: sql<number>`coalesce(max(${researchSteps.round}), 0)::int`,
      waiting: sql<number>`count(*) filter (where ${researchSteps.status} in ('queued', 'running'))::int`,
      all: sql<number>`count(*)::int`,
    })
    .from(researchSteps)
    .where(and(eq(researchSteps.sessionId, id), isNotNull(researchSteps.ord)));
  return { busy: !!busy, ...n };
}

/** One last answer from what there is, in a round of its own so that it comes after everything else. */
async function close(tx: DbExecutor, run: ResearchSession, top: number, closing: Closing): Promise<void> {
  const [f] = await tx.select({ id: facts.id }).from(facts).where(and(eq(facts.sessionId, run.id), isNull(facts.dismissedAt))).limit(1);
  if (!f && closing === 'stopped') return finish(tx, run.id, 'cancelled', 'Stopped before anything was found.', 'Stopped');
  if (!f) {
    // Pages read and no fault: it did its work, and there was nothing to find.
    const [read] = run.errorMessage ? [] : await tx.select({ id: sources.id }).from(sources).where(and(eq(sources.sessionId, run.id), inArray(sources.readState, ['read', 'used']))).limit(1);
    return finish(tx, run.id, read ? 'complete' : 'failed', 'It reached its end date without finding anything that answered the question.', read ? 'Finished' : 'Could not finish');
  }
  const round = Math.max(run.round, top) + 1;
  await skipRounds(run.id, tx);
  await tx
    .update(researchSessions)
    .set({ status: 'working', round, stopRequestedAt: null, pauseRequestedAt: null, nextRoundAt: null })
    .where(eq(researchSessions.id, run.id));
  await enqueue(closingSteps(run.id, round, closing), tx);
}

/** Lock one run and act on it, unless somebody else has it. */
async function each(ids: Array<{ id: string }>, act: (tx: DbExecutor, run: ResearchSession) => Promise<boolean>): Promise<number> {
  let n = 0;
  for (const { id } of ids) {
    n += await db.transaction(async (tx) => {
      const [run] = await tx.select().from(researchSessions).where(eq(researchSessions.id, id)).for('update', { skipLocked: true });
      return run && (await act(tx, run)) ? 1 : 0;
    });
  }
  return n;
}

/** A thing being made, or a claim being checked, whose worker died every time: say so on the thing itself. */
async function closeAbandoned(): Promise<void> {
  for (const step of await failAbandoned()) {
    const p = step.payload as { artefactId?: string; checkId?: string };
    if (step.kind === 'make' && p.artefactId) {
      await db.update(researchArtefacts).set({ status: 'failed', error: 'It could not be made. Try again.', updatedAt: new Date() })
        .where(and(eq(researchArtefacts.id, p.artefactId), inArray(researchArtefacts.status, ['queued', 'working'])));
    }
    if (step.kind === 'check-claim' && p.checkId) {
      await db.update(researchChecks).set({ status: 'failed', error: 'The check could not be finished.' })
        .where(and(eq(researchChecks.id, p.checkId), inArray(researchChecks.status, ['queued', 'working'])));
    }
  }
}

export async function tend(now = new Date()): Promise<Tended> {
  await closeAbandoned();
  const s = researchSessions;
  const live = (...where: Parameters<typeof and>) => db.select({ id: s.id }).from(s).where(and(eq(s.engine, 'steps'), inArray(s.status, [...LIVE_STATUSES]), ...where));

  const paused = await each(await live(isNotNull(s.pauseRequestedAt), isNull(s.stopRequestedAt), inArray(s.status, ['working', 'resting'])), async (tx, run) => {
    if (!run.pauseRequestedAt || (await stepsOf(tx, run.id)).busy) return false;
    await tx.update(s).set({ status: 'paused' }).where(eq(s.id, run.id));
    return true;
  });

  // A step in hand finishes first: the last answer should have what it found.
  let closing = await each(await live(isNotNull(s.stopRequestedAt)), async (tx, run) => {
    const steps = await stepsOf(tx, run.id);
    if (!run.stopRequestedAt || steps.busy) return false;
    await close(tx, run, steps.top, 'stopped');
    return true;
  });
  closing += await each(await live(eq(s.status, 'resting'), lte(s.endsAt, now)), async (tx, run) => {
    if (run.status !== 'resting') return false;
    await close(tx, run, (await stepsOf(tx, run.id)).top, 'ended');
    return true;
  });

  const woken = await wakeRestingRuns(now);

  // `working` with nothing waiting: a planning step gave up, or the process died in between.
  const idle = await live(eq(s.status, 'working'), sql`NOT EXISTS (SELECT 1 FROM research_step q WHERE q.session_id = ${s.id} AND q.ord IS NOT NULL AND q.status IN ('queued', 'running'))`);
  const rescued = await each(idle, async (tx, run) => {
    const steps = await stepsOf(tx, run.id);
    if (run.status !== 'working' || steps.waiting) return false;
    const round = Math.max(1, run.round);
    const fresh = steps.all === 0
      ? await enqueue([{ sessionId: run.id, kind: 'plan', key: `plan:${round}`, round }], tx)
      : await enqueue([{ sessionId: run.id, kind: 'settle', key: `settle:${round}`, round }], tx, { revive: true });
    if (fresh) return true;
    const why = 'The last round could not be closed properly.';
    const [last] = await tx.select({ status: researchSteps.status }).from(researchSteps).where(and(eq(researchSteps.sessionId, run.id), eq(researchSteps.key, `settle:${round}`))).limit(1);
    // Settled already, and given something since: that wants a round of its own.
    if (last?.status === 'done') await newRound(tx, run);
    // One bad round does not end a run of weeks.
    else if (run.mode === 'standing') {
      await tx
        .update(s)
        .set({ status: 'resting', nextRoundAt: new Date(now.getTime() + (run.cadenceHours ?? 24) * HOUR), errorMessage: why })
        .where(eq(s.id, run.id));
    } else await finish(tx, run.id, 'partial', why, 'Finished, with something missing');
    return true;
  });
  return { paused, closing, woken, rescued };
}
