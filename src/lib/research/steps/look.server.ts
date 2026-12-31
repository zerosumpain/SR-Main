/** Ask one source one question and queue what is worth reading. */
import { eq } from 'drizzle-orm';
import { db } from '$lib/db';
import { researchLeads } from '$lib/db/schema';
import { AllowanceSpent } from '$lib/context/research-step';
import type { StepHandler } from '../drain.server';
import { adapterFor } from '../sources/registry';
import { lookUp } from './look-up.server';
import { plural, queueReads, runOf, withinAllowance } from './run.server';

export const look: StepHandler = withinAllowance(async ({ step, signal }) => {
  const run = await runOf(step);
  const p = step.payload as { source: string; query: string; leadId?: string | null; since?: string; take?: number };
  const label = adapterFor(p.source)?.label ?? p.source;
  try {
    const { sourceIds, found } = await lookUp(
      step, run, { mark: 'searched', source: p.source, query: p.query, since: p.since, take: p.take ?? 3, leadId: p.leadId ?? undefined }, signal,
    );
    const queued = await queueReads(run.row.id, step.round, sourceIds);
    return {
      note: `${label}: "${p.query.slice(0, 80)}" found ${plural(found, 'result')}${sourceIds.length ? `, ${sourceIds.length} worth reading` : found ? ', none of them new and on the question' : ''}`,
      result: { found, chosen: sourceIds.length, queued },
    };
  } catch (err) {
    // No money left for a search is an answer: the gap stays open and the next round can try again.
    if (!(err instanceof AllowanceSpent) || err.what !== 'paid searches') throw err;
    if (p.leadId) await db.update(researchLeads).set({ reason: 'No paid searches left for now' }).where(eq(researchLeads.id, p.leadId));
    return { note: `${label}: "${p.query.slice(0, 80)}" was not asked, because no paid searches are left for now`, result: { noPaid: true }, skipped: true };
  }
});
