/**
 * Today's workflow runs, read from Main's own tables: no call to the
 * Workflows app, so it can sit on the home page. Owner's live, top-level runs
 * only. Callers gate; the errors here are not for anyone else.
 */
import { and, asc, desc, eq, gt, gte, inArray, isNull, notLike, sql } from 'drizzle-orm';
import { db } from '$lib/db';
import { orchestratorChats, workflowInteractions, workflowRuns, workflowSchedules, workflows } from '$lib/db/schema';
import { DAY_START } from '$lib/costs/ledger.server';
import { ownerWorkflows } from './owner-rows';
import { canvasSlug, wentWrong, workflowTitle, type WorkflowAsking, type WorkflowDay } from './day';

/** Every status a run can hold; named so the (status, started_at) index is used. */
const STATUSES = ['pending', 'queued', 'running', 'awaiting_human', 'paused', 'completed', 'completed_with_errors', 'failed', 'cancelled'];
const HOUSEKEEPING = 'Daydream commissioning maintenance';

/** The owner's own workflows: not a member's, not another app's registered jobs, not the housekeeping timer. */
export const countedWorkflows = () => and(ownerWorkflows(), notLike(workflows.name, 'canvas:reg--%'), sql`${workflows.name} <> ${HOUSEKEEPING}`);

/**
 * What counts as a run, everywhere a run is counted (the desk, admin, /now):
 * live, top level, one of the owner's workflows. One that finished with errors
 * finished, but not cleanly. Needs `workflows` joined.
 */
export const countedRuns = () => and(countedWorkflows(), inArray(workflowRuns.status, STATUSES), eq(workflowRuns.mode, 'live'), isNull(workflowRuns.parentRunId));

export async function loadWorkflowDay(now = new Date()): Promise<WorkflowDay> {
  const mine = countedWorkflows();
  const [rows, waiting, schedules] = await Promise.all([
    db
      .select({
        id: workflows.id,
        name: workflows.name,
        description: workflows.description,
        ran: sql<number>`count(*)::int`,
        failed: sql<number>`(count(*) filter (where ${workflowRuns.status} in ('failed', 'completed_with_errors')))::int`,
        running: sql<number>`(count(*) filter (where ${workflowRuns.status} = 'running'))::int`,
        lastStatus: sql<string>`(array_agg(${workflowRuns.status} order by ${workflowRuns.startedAt} desc))[1]`,
        lastAt: sql<string>`max(${workflowRuns.startedAt})`,
        error: sql<string | null>`(array_agg(${workflowRuns.error} order by ${workflowRuns.startedAt} desc) filter (where ${workflowRuns.error} is not null))[1]`,
      })
      .from(workflowRuns)
      .innerJoin(workflows, eq(workflows.id, workflowRuns.workflowId))
      .where(and(countedRuns(), gte(workflowRuns.startedAt, DAY_START)))
      .groupBy(workflows.id, workflows.name, workflows.description),
    db
      .select({ name: workflows.name, description: workflows.description, at: workflowInteractions.openedAt })
      .from(workflowInteractions)
      .innerJoin(workflowRuns, eq(workflowRuns.id, workflowInteractions.runId))
      .innerJoin(workflows, eq(workflows.id, workflowRuns.workflowId))
      .where(and(mine, isNull(workflowInteractions.resolvedAt), eq(workflowInteractions.cancelled, false), gt(workflowInteractions.expiresAt, now)))
      .limit(10),
    db
      .select({ name: workflows.name, description: workflows.description, at: workflowSchedules.nextRunAt })
      .from(workflowSchedules)
      .innerJoin(workflows, eq(workflows.id, workflowSchedules.workflowId))
      .where(and(mine, eq(workflowSchedules.enabled, true)))
      .orderBy(asc(workflowSchedules.nextRunAt)),
  ]);
  const named = (r: { name: string; description: string | null }) => ({ slug: canvasSlug(r.name), title: workflowTitle(r.name, r.description) });
  const next = schedules.find((s) => s.at && s.at > now);
  return {
    ran: rows.reduce((n, r) => n + r.ran, 0),
    failed: rows.reduce((n, r) => n + r.failed, 0),
    running: rows.reduce((n, r) => n + r.running, 0),
    waiting: waiting.map((w) => ({ ...named(w), at: w.at.toISOString() })),
    rows: rows
      .map((r) => ({
        ...named(r),
        workflowId: r.id,
        ran: r.ran,
        failed: r.failed,
        running: r.running > 0,
        lastAt: new Date(r.lastAt).toISOString(),
        lastStatus: r.lastStatus,
        error: r.error?.split('\n')[0].slice(0, 200) ?? null,
      }))
      .sort((a, b) => Number(wentWrong(b)) - Number(wentWrong(a)) || Number(b.failed > 0) - Number(a.failed > 0) || b.lastAt.localeCompare(a.lastAt)),
    next: next?.at ? { ...named(next), at: next.at.toISOString() } : null,
    schedulesOn: schedules.length,
  };
}

/**
 * Workflows jkai has begun building from a description and cannot finish until
 * he answers it. SR-Workflows keeps that in the canvas's own chat
 * (`build-state.server.ts`), where the newest marker is the one that counts.
 */
export async function workflowsAsking(): Promise<WorkflowAsking[]> {
  const built = sql`${orchestratorChats.metadata}->'nativeBuild'`;
  const newest = await db
    .selectDistinctOn([orchestratorChats.workflowId], {
      name: workflows.name, description: workflows.description, at: orchestratorChats.createdAt,
      status: sql<string | null>`${built}->>'status'`, question: sql<string | null>`${built}->>'question'`,
    })
    .from(orchestratorChats)
    .innerJoin(workflows, eq(workflows.id, orchestratorChats.workflowId))
    .where(and(ownerWorkflows(), sql`${orchestratorChats.metadata} ? 'nativeBuild'`))
    .orderBy(orchestratorChats.workflowId, desc(orchestratorChats.createdAt));
  return newest.flatMap((r) => {
    const slug = canvasSlug(r.name);
    return r.status === 'needs_input' && slug ? [{ slug, title: workflowTitle(r.name, r.description), question: r.question, at: r.at.toISOString() }] : [];
  });
}
