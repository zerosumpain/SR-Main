/**
 * End the round: finish the run, start the next round, or rest until it is due.
 *
 * The decision and what follows from it are one transaction, this step's own
 * record included, so a run is settled once however often the step is tried.
 */
import { and, eq, isNull, lt, sql } from 'drizzle-orm';
import { db, type DbExecutor } from '$lib/db';
import { facts, researchLeads, researchSessions, researchSteps, researchUpdates, sources } from '$lib/db/schema';
import { commitSessionGraph } from '$lib/deepdive/graph-commit';
import type { StepHandler } from '../drain.server';
import { enqueue } from '../queue.server';
import type { ResearchMode, StepReport } from '../types';
import { gapHours } from '../watch.server';
import { askedSince, carryOver, closingOf, KEPT_FOR_WRITING, modelCallsLeft, plural, readsSoFar, roundsSoFar, runOf, skipRounds, type Run } from './run.server';
import { decide } from './verdict';

const HOUR = 60 * 60_000;
type StepRow = Pick<typeof researchSteps.$inferSelect, 'kind' | 'round' | 'status' | 'error' | 'result'>;

/** What failed for good and leaves the answer short, in words the owner can use. A page that would not open is not a fault. */
export function faultsOf(steps: StepRow[], round: number, mode: ResearchMode): string[] {
  // A run of weeks is judged on its latest round, not on a bad day last month.
  const mine = steps.filter((s) => mode === 'once' || s.round === round);
  const of = (kind: string) => mine.filter((s) => s.kind === kind);
  const failed = (kind: string) => of(kind).filter((s) => s.status === 'failed');
  const why = (kind: string) => {
    const error = failed(kind).at(-1)?.error?.replace(/\s+/g, ' ').trim().slice(0, 160);
    return error ? ` (${error.replace(/[.\s]+$/, '')})` : '';
  };
  const out: string[] = [];
  if (failed('plan').length) out.push(`A round could not be planned${why('plan')}.`);
  if (failed('look').length * 2 > of('look').length) out.push(`${failed('look').length} of ${plural(of('look').length, 'search', 'searches')} failed${why('look')}.`);
  if (failed('extract').length * 3 > of('extract').length) out.push(`${failed('extract').length} of ${plural(of('extract').length, 'part')} of the pages opened could not be studied${why('extract')}.`);
  if (failed('compare').length) out.push(`Some findings were not compared with each other${why('compare')}.`);
  // Only the last answer counts: a later one makes up for it.
  if (steps.some((s) => s.kind === 'write' && s.round === round && s.status === 'failed')) out.push(`The latest answer could not be written${why('write')}.`);
  return out;
}

/**
 * Research the intel graph asked for goes back into it: a commission whose
 * answer never returned would do nothing. The owner's runs only, because it is
 * his graph. Committing again merges only what changed, so a second try is safe.
 */
async function commitIfCommissioned(run: Run, to: string): Promise<void> {
  const seed = run.row.seedContext as { fromIntel?: unknown } | null;
  if (seed?.fromIntel !== true || run.row.principalId !== 'owner' || !['rest', 'complete', 'partial'].includes(to)) return;
  try {
    await commitSessionGraph(run.row.id);
  } catch (err) {
    // The research stands either way, and it can still be added by hand.
    console.warn('[research] commissioned graph not queued:', err instanceof Error ? err.message : err);
  }
}

async function figures(run: Run) {
  const id = run.row.id;
  const [[s], [f], [d]] = await Promise.all([
    db.select({
      found: sql<number>`count(*)::int`,
      read: sql<number>`count(*) filter (where ${sources.readState} in ('read', 'used'))::int`,
    }).from(sources).where(eq(sources.sessionId, id)),
    db.select({
      all: sql<number>`count(*)::int`,
      disputes: sql<number>`count(*) filter (where ${facts.standing} = 'disputed')::int`,
    }).from(facts).where(and(eq(facts.sessionId, id), isNull(facts.dismissedAt))),
    db.select({ n: sql<number>`count(*)::int` }).from(sources).innerJoin(researchLeads, eq(researchLeads.id, sources.leadId))
      .where(and(eq(sources.sessionId, id), eq(sources.readState, 'found'), eq(researchLeads.origin, 'hypothesis'))),
  ]);
  return { pagesFound: s.found, pagesRead: s.read, findings: f.all, disputes: f.disputes, doubtsUnread: d.n };
}

/**
 * A page or a question given to the run while its round was ending. Only after a
 * plan that worked, so that a run which cannot plan does not go round for ever.
 */
async function givenSince(tx: DbExecutor, id: string, ord: number, steps: StepRow[], round: number): Promise<boolean> {
  if (!steps.some((s) => s.kind === 'plan' && s.round === round && s.status === 'done')) return false;
  const [page] = await tx
    .select({ id: researchSteps.id })
    .from(researchSteps)
    .where(and(eq(researchSteps.sessionId, id), eq(researchSteps.status, 'queued'), lt(researchSteps.ord, ord)))
    .limit(1);
  return !!page || askedSince(id, tx);
}

export const settle: StepHandler = async ({ step }) => {
  const run = await runOf(step);
  const id = run.row.id;
  const moved = { note: 'The run had already moved on', skipped: true };
  if (run.row.status !== 'working' || run.row.round > step.round) return moved;

  const steps = await db
    .select({ kind: researchSteps.kind, round: researchSteps.round, status: researchSteps.status, error: researchSteps.error, result: researchSteps.result })
    .from(researchSteps)
    .where(eq(researchSteps.sessionId, id))
    .orderBy(researchSteps.createdAt);
  const compared = steps.filter((s) => s.kind === 'compare' && s.round === step.round && s.status === 'done').at(-1)?.result as { fresh?: number; moved?: number } | undefined;
  const now = new Date();
  const mode: ResearchMode = run.row.mode === 'standing' ? 'standing' : 'once';
  const report = run.row.report as StepReport | null;
  const thinkingLeft = (await modelCallsLeft(run)) - KEPT_FOR_WRITING;
  const found = await figures(run);
  const verdict = decide({
    ...found,
    mode,
    rounds: await roundsSoFar(id),
    limits: run.limits,
    closing: closingOf(step),
    timeUp: mode === 'standing' && !!run.row.endsAt && run.row.endsAt <= now,
    fresh: compared?.fresh ?? 0,
    moved: compared?.moved ?? 0,
    openQuestions: report?.engine === 'steps' ? report.open_questions.length : 0,
    pagesLeft: run.limits.maxDocuments - (await readsSoFar(id)),
    thinkingLeft,
    faults: faultsOf(steps, step.round, mode),
    hasReport: report?.engine === 'steps',
  });

  let quietRounds = verdict.quiet ? 1 : 0;
  if (verdict.quiet) {
    for (const s of steps.filter((x) => x.kind === 'settle' && x.status === 'done').reverse()) {
      if (!(s.result as { quiet?: boolean } | null)?.quiet) break;
      quietRounds += 1;
    }
  }

  if (found.findings) await commitIfCommissioned(run, verdict.to);

  return db.transaction(async (tx) => {
    const [row] = await tx.select().from(researchSessions).where(eq(researchSessions.id, id)).for('update');
    const [mine] = await tx.select({ leaseBy: researchSteps.leaseBy, status: researchSteps.status }).from(researchSteps).where(eq(researchSteps.id, step.id)).for('update');
    // Stopped, paused, or settled by another worker while this was being worked out.
    if (!row || row.status !== 'working' || row.round > step.round) return moved;
    if (!mine || mine.leaseBy !== step.leaseBy || mine.status !== step.status) throw new Error('Another worker has this step');

    const given = verdict.to !== 'next' && !closingOf(step) && thinkingLeft > 0 && (await givenSince(tx, id, step.ord ?? 0, steps, step.round));
    const to = given ? 'next' : verdict.to;
    const why = given ? 'Something was added while this round was ending' : verdict.why;
    let note = why;
    if (to === 'next') {
      const round = step.round + 1;
      await skipRounds(id, tx);
      await carryOver(id, round, tx);
      await tx.update(researchSessions).set({ round, errorMessage: null }).where(eq(researchSessions.id, id));
      await enqueue([{ sessionId: id, kind: 'plan', key: `plan:${round}`, round }], tx);
      note = `${why}: starting another round`;
    } else if (to === 'rest') {
      const hours = gapHours(row.cadenceHours ?? 24, quietRounds);
      const due = new Date(now.getTime() + hours * HOUR);
      const nextRoundAt = row.endsAt && row.endsAt < due ? row.endsAt : due;
      await tx
        .update(researchSessions)
        .set({ status: 'resting', nextRoundAt, errorMessage: faultsOf(steps, step.round, mode).join(' ') || null })
        .where(eq(researchSessions.id, id));
      note = `${verdict.why}. Looking again in ${hours < 48 ? plural(Math.round(hours), 'hour') : plural(Math.round(hours / 24), 'day')}`;
    } else {
      // A run made to last weeks would overflow the column, and its resting time says nothing.
      const durationMs = mode === 'once' ? Math.min(2_000_000_000, now.getTime() - row.createdAt.getTime()) : null;
      await skipRounds(id, tx);
      await tx
        .update(researchSessions)
        .set({ status: to, completedAt: now, nextRoundAt: null, durationMs, errorMessage: to === 'complete' && found.findings ? null : verdict.why })
        .where(eq(researchSessions.id, id));
      await tx.insert(researchUpdates).values({ sessionId: id, kind: 'note', headline: { complete: 'Finished', partial: 'Finished, with something missing', failed: 'Could not finish', cancelled: 'Stopped' }[to], body: verdict.why });
    }
    // Recorded here as well as by the queue: once the run is over, nobody would claim this step again.
    await tx
      .update(researchSteps)
      .set({ status: 'done', note, result: { to, quiet: verdict.quiet, quietRounds }, finishedAt: now, leaseBy: null, leaseUntil: null })
      .where(eq(researchSteps.id, step.id));
    return { note, result: { to, quiet: verdict.quiet, quietRounds } };
  });
};
