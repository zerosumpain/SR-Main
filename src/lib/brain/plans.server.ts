// src/lib/brain/plans.server.ts
//
// The rows behind a plan, and every change of its state: offered, approved,
// declined, stopped, answered. `plans.ts` holds the rules; `runner.server.ts`
// does the steps. The routes, the one list and jkai's tools all come through
// here, so a yes means the same wherever it is pressed.

import { and, asc, desc, eq, gte, inArray, isNotNull, isNull, lte, sql } from 'drizzle-orm';
import { db, type DbExecutor } from '$lib/db';
import { blogPosts, heartbeatActions, jkaiAct, jkaiAmbition, jkaiAmbitionLog, jkaiEvidenceResults, jkaiPlan, jkaiPlanStep, workflowFiles, workflows } from '$lib/db/schema';
import { workflowTitle } from '$lib/workflows-client/day';
import { unattendedPrincipal } from '$lib/tools/in-process-principal';
import { loadToolRegistry } from '$lib/tools/load-registry';
import { tools } from '$lib/tools/registry-internal';
import { principalArgsHash } from '$lib/tools/principal-intake';
import type { ToolTier } from '$lib/tools/invoke-contract';
import { askForLook, stopPlansIn, touchAmbition, type LogRef } from './ambitions.server';
import type { PlanDetail } from './grant.server';
import { limitLines, mayStart, needsOwnYes, readsBefore, specHash, versionOf, checkPlan, OFFER_DAYS, type Approval, type Find, type OfferPlan, type Origin, type Prepared, type Spec, type WaitFor } from './plans';
import { EVERYTHING, holdsOf, type Holds } from './reads';
import { endRun } from './runs.server';
import { exactFor } from './serious';
import type { Limits, NextView, PlanState, PlanView, Serious, Standing, StepKind, StepState, StepView } from './types';

export type { OfferPlan, OfferStep, Approval } from './plans';

export class PlanError extends Error {
  constructor(
    readonly status: 400 | 404 | 409,
    message: string,
  ) {
    super(message);
  }
}

export const GONE = 'That plan is no longer there.';
export const CHANGED = 'That plan has changed since you read it. Read it again before you answer.';
const ANSWERED = 'That plan has already been answered.';
export const WENT_QUIET = `Nobody answered in ${OFFER_DAYS} days, so it was put away. Nothing was done.`;
export const PLANS_JOB = 'jkai-plans';

export type PlanRow = typeof jkaiPlan.$inferSelect;
export type StepRow = typeof jkaiPlanStep.$inferSelect;
export interface Kept {
  plan: PlanRow;
  steps: StepRow[];
}

export const detailOf = (plan: PlanRow): PlanDetail => (plan.detail ?? {}) as PlanDetail;
export const originOf = (plan: PlanRow): Origin => (plan.origin ?? {}) as Origin;

export async function toolFinder(): Promise<Find> {
  await loadToolRegistry();
  return (name) => tools.find((t) => t.name === name);
}

export async function keptPlan(id: string, on: DbExecutor = db): Promise<Kept | null> {
  const [plan] = await on.select().from(jkaiPlan).where(eq(jkaiPlan.id, id)).limit(1);
  if (!plan) return null;
  return { plan, steps: await on.select().from(jkaiPlanStep).where(eq(jkaiPlanStep.planId, id)).orderBy(asc(jkaiPlanStep.seq)) };
}

/** A step row in the shape the rules read. */
export function asPrepared(s: StepRow, detail: PlanDetail): Prepared {
  return {
    kind: s.kind as StepKind,
    title: s.title,
    detail: s.detail,
    tool: s.tool,
    args: s.args as Record<string, unknown> | null,
    argsHash: s.argsHash,
    limits: s.limits as Limits | null,
    serious: s.serious as Serious | null,
    later: detail.later?.includes(s.id) ?? false,
    maxUses: s.maxUses,
    runAfter: s.runAfter?.toISOString() ?? null,
    waitFor: s.waitFor as WaitFor | null,
    tier: null,
  };
}

const specOf = (plan: Pick<PlanRow, 'title' | 'why' | 'ambitionId' | 'origin'>, detail: PlanDetail, ids: string[], steps: Spec['steps']): Spec => ({
  title: plan.title,
  why: plan.why,
  ambitionId: plan.ambitionId,
  origin: plan.origin,
  checked: detail.checked ?? [],
  touches: detail.touches ?? [],
  named: ids.map((id) => detail.named?.[id] ?? null),
  steps,
});

/** The hash of a kept plan. A step's words written later are part of it from the moment they are frozen. */
export const hashOf = (plan: PlanRow, detail: PlanDetail, steps: StepRow[]): string =>
  specHash(specOf(plan, detail, steps.map((s) => s.id), steps.map((s) => asPrepared(s, detail))));

/** A workflow is only ever named by its id, serious or not. */
const namesAFlow = (tool: string, args: Record<string, unknown>): boolean => tool.startsWith('workflow_') && typeof args.workflowId === 'string';

/**
 * Which entry, file, post or wish a serious call's bare id is, read by code: he
 * cannot say yes to a long number. Null when the arguments say it themselves, or
 * when it cannot be read, and then the id stands alone on the card.
 */
export async function whichOne(tool: string, args: Record<string, unknown>): Promise<string | null> {
  const rowsOf = async (read: string, given: Record<string, unknown>, key: string): Promise<Array<Record<string, unknown>>> => {
    const r = await (await loadToolRegistry()).executeTool(read, given, { emit: () => {}, principal: unattendedPrincipal('jkai-plan-card', [read], 'heartbeat'), principalId: 'owner' });
    const list = (r.data as Record<string, unknown> | undefined)?.[key];
    return r.success && Array.isArray(list) ? list : [];
  };
  const title = (row: Record<string, unknown> | undefined) => (typeof row?.title === 'string' && row.title.trim() ? row.title.trim().slice(0, 200) : null);
  try {
    if (tool === 'apple_calendar_delete') {
      // The diary gives so many entries at a time, earliest first: go on from the last of them.
      let e: Record<string, unknown> | undefined;
      for (let from = '-30d', looks = 0; !e && looks < 12; looks++) {
        const events = await rowsOf('apple_calendar_list', { calendar: args.calendar, dateRangeStart: from, dateRangeEnd: '+1y' }, 'events');
        e = events.find((x) => x.id === args.eventId);
        const last = events.at(-1)?.start;
        if (typeof last !== 'string' || last === from) break;
        from = last;
      }
      const day = typeof e?.start === 'string' ? new Date(e.start).toLocaleString('en-GB', { timeZone: 'Europe/London', weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : '';
      return title(e) && [title(e), day].filter(Boolean).join(', ');
    }
    if (namesAFlow(tool, args)) {
      const [w] = await db.select({ name: workflows.name, description: workflows.description }).from(workflows).where(eq(workflows.id, String(args.workflowId))).limit(1);
      return w ? workflowTitle(w.name, w.description) : null;
    }
    if (tool === 'wishlist_update') return title((await rowsOf('wishlist_list', { includeSettled: true }, 'items')).find((x) => x.id === args.id));
    if (tool === 'blog_update') return title((await db.select({ title: blogPosts.title }).from(blogPosts).where(eq(blogPosts.id, Number(args.id))).limit(1))[0]);
    if (tool === 'file_share_link') return (await db.select({ name: workflowFiles.name }).from(workflowFiles).where(eq(workflowFiles.id, String(args.fileId))).limit(1))[0]?.name ?? null;
  } catch (err) {
    console.error(`[brain] what ${tool} is about could not be read:`, err instanceof Error ? err.message : err);
  }
  return null;
}

// ── Reading ─────────────────────────────────────────────────────────────────

/** The words of a card come from the step's own arguments, never from a model's account of them. */
function exactOf(s: StepRow, named?: string): StepView['exact'] {
  const args = s.args as Record<string, unknown> | null;
  if (s.tool) {
    if (args) return [...(named ? [{ label: 'Which one', value: named }] : []), ...exactFor(s.tool, args)];
    return s.limits ? limitLines(s.limits as Limits) : [{ label: 'Words', value: 'written when it gets there, and shown to you first' }];
  }
  if (typeof args?.question === 'string') return [{ label: 'Question', value: args.question }];
  const wait = s.waitFor as WaitFor | null;
  return wait ? [{ label: 'Waits for', value: `${wait.type}, until ${wait.by.slice(0, 10)} at the latest` }] : [];
}

export function toView({ plan, steps }: Kept, undo: ReadonlyMap<string, number> = new Map()): PlanView {
  const detail = detailOf(plan);
  const origin = originOf(plan);
  const asks = plan.state === 'waiting' ? (detail.asks ?? null) : null;
  const signs = (s: StepRow) => !!s.serious && s.state !== 'done';
  return {
    id: plan.id,
    ambitionId: plan.ambitionId,
    title: plan.title,
    why: plan.why,
    state: plan.state as PlanState,
    steps: steps.map((s) => ({
      id: s.id,
      seq: s.seq,
      kind: s.kind as StepKind,
      title: s.title,
      detail: s.detail,
      state: s.state as StepState,
      serious: s.serious as Serious | null,
      exact: exactOf(s, detail.named?.[s.id]),
      proof: s.proof,
      runAfter: s.runAfter?.toISOString() ?? null,
      endedAt: s.endedAt?.toISOString() ?? null,
      undo: undo.get(s.id) ?? null,
    })),
    checked: detail.checked ?? [],
    touches: detail.touches ?? [],
    version: versionOf(plan),
    faceId: asks ? asks.kind === 'yes' && steps.some((s) => s.id === asks.step && signs(s)) : steps.some(signs),
    asks,
    offeredAt: plan.createdAt.toISOString(),
    thread: origin.thread ?? null,
    note: origin.note ?? null,
  };
}

/** The acts of these plans that can still be taken back, by step. */
async function undoable(planIds: string[]): Promise<Map<string, number>> {
  if (!planIds.length) return new Map();
  const rows = await db
    .select({ id: jkaiAct.id, stepId: jkaiAct.stepId })
    .from(jkaiAct)
    .where(and(inArray(jkaiAct.planId, planIds), eq(jkaiAct.state, 'done'), isNotNull(jkaiAct.undo), isNull(jkaiAct.undoneAt)))
    .orderBy(asc(jkaiAct.id));
  return new Map(rows.flatMap((r) => (r.stepId ? [[r.stepId, r.id] as const] : [])));
}

async function views(plans: PlanRow[]): Promise<PlanView[]> {
  if (!plans.length) return [];
  const ids = plans.map((p) => p.id);
  const [steps, undo] = await Promise.all([
    db.select().from(jkaiPlanStep).where(inArray(jkaiPlanStep.planId, ids)).orderBy(asc(jkaiPlanStep.seq)),
    undoable(ids),
  ]);
  return plans.map((plan) => toView({ plan, steps: steps.filter((s) => s.planId === plan.id) }, undo));
}

export async function loadPlan(id: string): Promise<PlanView | null> {
  const [plan] = await db.select().from(jkaiPlan).where(eq(jkaiPlan.id, id)).limit(1);
  return plan ? (await views([plan]))[0] : null;
}

const mustLoad = async (id: string): Promise<PlanView> => (await loadPlan(id)) as PlanView;

/** Waiting for him, then offered, then running. */
export async function openPlans(): Promise<PlanView[]> {
  const rank = sql`CASE ${jkaiPlan.state} WHEN 'waiting' THEN 0 WHEN 'offered' THEN 1 ELSE 2 END`;
  return views(await db.select().from(jkaiPlan).where(inArray(jkaiPlan.state, ['offered', 'waiting', 'running'])).orderBy(rank, desc(jkaiPlan.createdAt)).limit(50));
}

/** The steps of plans under way that are waiting, or have a day they are due. */
export async function planSteps(now = new Date()): Promise<NextView[]> {
  const rows = await db
    .select({ plan: jkaiPlan, step: jkaiPlanStep })
    .from(jkaiPlanStep)
    .innerJoin(jkaiPlan, eq(jkaiPlan.id, jkaiPlanStep.planId))
    .where(and(inArray(jkaiPlan.state, ['running', 'waiting']), inArray(jkaiPlanStep.state, ['todo', 'waiting'])))
    .orderBy(asc(jkaiPlanStep.seq));
  return rows.flatMap(({ plan, step }) => {
    const asks = detailOf(plan).asks?.step === step.id;
    const dated = !!step.runAfter && step.runAfter > now;
    if (step.state === 'todo' && !dated) return [];
    const wait = step.waitFor as WaitFor | null;
    return [{
      id: `step:${step.id}`,
      ambitionId: plan.ambitionId,
      title: step.title,
      detail: plan.title,
      at: dated ? step.runAfter!.toISOString() : (wait?.by ?? null),
      waits: asks ? ('him' as const) : wait || step.state === 'waiting' ? ('event' as const) : ('time' as const),
      planId: plan.id,
    }];
  });
}

/** Those that stopped part way this last week and he has not put away. */
export async function failedPlans(now = new Date()): Promise<PlanView[]> {
  const rows = await db
    .select()
    .from(jkaiPlan)
    .where(and(eq(jkaiPlan.state, 'failed'), gte(jkaiPlan.endedAt, new Date(now.getTime() - 7 * 86_400_000)), sql`coalesce(${jkaiPlan.detail}->>'seen', '') <> 'true'`))
    .orderBy(desc(jkaiPlan.endedAt))
    .limit(10);
  return views(rows);
}

/** For the one list: what is offered or stopped for him, what stopped part way, and when each offer goes quiet. */
export async function plansForHim(now = new Date()): Promise<Array<{ plan: PlanView; runsOut: string | null }>> {
  const plans = [...(await openPlans()).filter((p) => p.state !== 'running'), ...(await failedPlans(now))];
  if (!plans.length) return [];
  const rows = await db.select({ id: jkaiPlan.id, at: jkaiPlan.expiresAt }).from(jkaiPlan).where(inArray(jkaiPlan.id, plans.map((p) => p.id)));
  const out = new Map(rows.map((r) => [r.id, r.at?.toISOString() ?? null]));
  return plans.map((plan) => ({ plan, runsOut: out.get(plan.id) ?? null }));
}

/** What the plan did or did not come to, in his ambition's record. Never stops the work. */
export async function noteOnAmbition(plan: Pick<PlanRow, 'id' | 'ambitionId'>, kind: 'act' | 'answer' | 'state', text: string, ref: LogRef = {}): Promise<void> {
  if (!plan.ambitionId) return;
  try {
    await db.insert(jkaiAmbitionLog).values({ ambitionId: plan.ambitionId, kind, text: text.slice(0, 600), ref: { ...ref, planId: plan.id } });
  } catch (err) {
    console.error('[brain] ambition log not written:', err instanceof Error ? err.message : err);
  }
}

/** He did something about it: that goes in the record, and the ambition's silence is over. */
async function heDid(plan: PlanRow, kind: 'answer' | 'state', text: string): Promise<void> {
  if (!plan.ambitionId) return;
  await noteOnAmbition(plan, kind, text);
  await touchAmbition(plan.ambitionId).catch((err) => console.error('[brain] his answer not counted:', err instanceof Error ? err.message : err));
}

/** It has ended, one way or the other: the ambition is due another look. Never stops the work. */
export async function lookAgain(plan: Pick<PlanRow, 'ambitionId'>): Promise<void> {
  if (plan.ambitionId) await askForLook(plan.ambitionId).catch((err) => console.error('[brain] the next look not brought forward:', err instanceof Error ? err.message : err));
}

// ── What may run by itself ──────────────────────────────────────────────────

export async function standingsFor(ambitionId: string | null): Promise<{ may: Standing[]; today: Map<string, number> }> {
  const none = { may: [], today: new Map<string, number>() };
  if (!ambitionId) return none;
  const [row] = await db.select({ may: jkaiAmbition.may, state: jkaiAmbition.state }).from(jkaiAmbition).where(eq(jkaiAmbition.id, ambitionId)).limit(1);
  // A rested or finished ambition has nothing running in its name.
  if (!row || row.state !== 'active') return none;
  const may = Array.isArray(row.may) ? (row.may as Standing[]) : [];
  const midnight = new Date();
  midnight.setHours(0, 0, 0, 0);
  const acts = await db
    .select({ tool: jkaiAct.tool, n: sql<number>`count(*)::int` })
    .from(jkaiAct)
    .where(and(eq(jkaiAct.ambitionId, ambitionId), gte(jkaiAct.at, midnight)))
    .groupBy(jkaiAct.tool);
  return { may, today: new Map(may.map((s) => [s.id, acts.find((a) => a.tool === s.tool)?.n ?? 0])) };
}

/** What the plan had already read when it was offered. What cannot be told counts as everything. */
async function originReads(origin: Origin): Promise<Holds> {
  if (!origin.thread || origin.look || origin.note) return EVERYTHING;
  try {
    const rows = await db.selectDistinct({ tool: jkaiEvidenceResults.tool }).from(jkaiEvidenceResults).where(eq(jkaiEvidenceResults.conversationId, origin.thread));
    return holdsOf(rows.map((r) => r.tool));
  } catch (err) {
    console.error('[brain] the chat could not be read back:', err instanceof Error ? err.message : err);
    return EVERYTHING;
  }
}

/** Have the runner look now rather than at its next tick. */
export async function wakeRunner(): Promise<void> {
  try {
    const now = new Date();
    await db.update(heartbeatActions).set({ nextRunAt: now, updatedAt: now }).where(eq(heartbeatActions.name, PLANS_JOB));
  } catch {
    // It comes round within a minute anyway.
  }
}

// ── Offering ────────────────────────────────────────────────────────────────

export async function offerPlan(o: OfferPlan): Promise<PlanView> {
  const checked = checkPlan(o, await toolFinder());
  if (!checked.ok) throw new PlanError(400, checked.error);
  const origin: Origin = Object.fromEntries(Object.entries(o.origin ?? {}).filter(([k, v]) => ['thread', 'note', 'look'].includes(k) && typeof v === 'string' && v));
  if (o.ambitionId) {
    const [a] = await db.select({ id: jkaiAmbition.id }).from(jkaiAmbition).where(eq(jkaiAmbition.id, o.ambitionId)).limit(1);
    if (!a) throw new PlanError(400, 'There is no ambition with that id.');
  }

  const id = crypto.randomUUID();
  const now = new Date();
  const ids = checked.steps.map(() => crypto.randomUUID());
  const read = await originReads(origin);
  const detail: PlanDetail = {
    checked: checked.checked,
    touches: checked.touches,
    origin: read,
    later: ids.filter((_, i) => checked.steps[i].later),
    tiers: Object.fromEntries(checked.steps.flatMap((s, i) => (s.tier ? [[ids[i], { effect: s.tier.effect, confirm: s.tier.confirm }] as const] : []))),
  };
  detail.named = Object.fromEntries((await Promise.all(checked.steps.map(async (s, i) => [ids[i], s.tool && s.args && (s.serious || namesAFlow(s.tool, s.args)) ? await whichOne(s.tool, s.args) : null] as const))).flatMap(([k, v]) => (v ? [[k, v]] : [])));
  const plan = { title: checked.title, why: checked.why, ambitionId: o.ambitionId ?? null, origin };
  const hash = specHash(specOf(plan, detail, ids, checked.steps));

  await db.transaction(async (tx) => {
    await tx.insert(jkaiPlan).values({ ...plan, id, detail, specHash: hash, expiresAt: new Date(now.getTime() + OFFER_DAYS * 86_400_000) });
    await tx.insert(jkaiPlanStep).values(
      checked.steps.map((s, i) => ({
        id: ids[i], planId: id, seq: i + 1, kind: s.kind, title: s.title, detail: s.detail, tool: s.tool, args: s.args, argsHash: s.argsHash,
        limits: s.limits, serious: s.serious, maxUses: s.maxUses, runAfter: s.runAfter ? new Date(s.runAfter) : null, waitFor: s.waitFor,
      })),
    );
    if (o.replaces) {
      // Only one he has not answered: something under way is stopped by him, not swapped out from under him.
      await tx
        .update(jkaiPlan)
        .set({ state: 'declined', detail: sql`${jkaiPlan.detail} || '{"declined":"replaced"}'::jsonb`, endedAt: now, updatedAt: now })
        .where(and(eq(jkaiPlan.id, o.replaces), eq(jkaiPlan.state, 'offered')));
    }
  });

  const { may, today } = await standingsFor(plan.ambitionId);
  const rules = { asked: o.asked === true, origin, read, steps: checked.steps, may, today };
  const by = mayStart('chat', rules) ? ('chat' as const) : mayStart('standing', rules) ? ('standing' as const) : null;
  if (!by) return mustLoad(id);
  return approvePlan(id, versionOf({ generation: 1, specHash: hash }), { by, ...(by === 'chat' ? { thread: origin.thread } : {}) });
}

// ── Answering ───────────────────────────────────────────────────────────────

const moved = (rows: unknown[]) => {
  if (!rows.length) throw new PlanError(409, CHANGED);
};
const proofOf = (approval: Approval, at: string) => ({ by: approval.by, at });

/** The plan as he read it, or a refusal in his words. */
async function asRead(id: string, version: string | undefined): Promise<Kept> {
  const kept = await keptPlan(id);
  if (!kept) throw new PlanError(404, GONE);
  if (version !== undefined && version !== versionOf(kept.plan)) throw new PlanError(409, CHANGED);
  return kept;
}

/** A change to a plan he read, made only if nothing else changed it first. */
const stillAsRead = (plan: PlanRow, state: string) =>
  and(eq(jkaiPlan.id, plan.id), eq(jkaiPlan.state, state), eq(jkaiPlan.generation, plan.generation), eq(jkaiPlan.specHash, plan.specHash));

export async function approvePlan(id: string, version: string, approval: Approval): Promise<PlanView> {
  const { plan, steps } = await asRead(id, version);
  if (plan.state !== 'offered') throw new PlanError(409, ANSWERED);
  const now = new Date();
  if (plan.expiresAt && plan.expiresAt <= now) throw new PlanError(409, WENT_QUIET);
  const detail = detailOf(plan);
  const prepared = steps.map((s) => asPrepared(s, detail));
  const read = detail.origin ?? EVERYTHING;

  if (approval.by === 'chat' || approval.by === 'standing') {
    const { may, today } = await standingsFor(plan.ambitionId);
    const origin = originOf(plan);
    const rules = { asked: approval.by === 'chat' && approval.thread === origin.thread, origin, read, steps: prepared, may, today };
    if (!mayStart(approval.by, rules)) throw new PlanError(409, 'That plan needs your yes on its card.');
  }

  const yes: NonNullable<PlanDetail['yes']> = {};
  steps.forEach((s, i) => {
    if (s.serious && s.argsHash && needsOwnYes(prepared[i], approval.by, readsBefore(read, prepared, i)) === null) {
      yes[s.id] = { hash: s.argsHash, ...proofOf(approval, now.toISOString()) };
    }
  });
  moved(
    await db
      .update(jkaiPlan)
      .set({ state: 'running', generation: plan.generation + 1, approvedAt: now, approval, expiresAt: null, detail: { ...detail, yes }, updatedAt: now })
      .where(stillAsRead(plan, 'offered'))
      .returning({ id: jkaiPlan.id }),
  );
  if (approval.by === 'standing') await noteOnAmbition(plan, 'state', `Begun without asking you: ${plan.title}`);
  else await heDid(plan, 'answer', `${approval.by === 'chat' ? 'You asked for' : 'You said yes to'}: ${plan.title}`);
  await wakeRunner();
  return mustLoad(id);
}

/** His yes to the exact words of the one step the plan stopped for. */
export async function approveStep(id: string, version: string, stepId: string, approval: Approval): Promise<PlanView> {
  const { plan, steps } = await asRead(id, version);
  const detail = detailOf(plan);
  const step = steps.find((s) => s.id === stepId);
  if (plan.state !== 'waiting' || detail.asks?.step !== stepId || detail.asks.kind !== 'yes' || !step?.argsHash) {
    throw new PlanError(409, 'That step is no longer waiting for your yes.');
  }
  if (approval.by !== 'session' && approval.by !== 'device') throw new PlanError(409, 'Those words need your own yes.');
  const now = new Date();
  await db.transaction(async (tx) => {
    const next = { ...detail, asks: null, yes: { ...detail.yes, [stepId]: { hash: step.argsHash!, ...proofOf(approval, now.toISOString()) } } };
    moved(
      await tx
        .update(jkaiPlan)
        .set({ state: 'running', generation: plan.generation + 1, detail: next, updatedAt: now })
        .where(stillAsRead(plan, 'waiting'))
        .returning({ id: jkaiPlan.id }),
    );
    await tx.update(jkaiPlanStep).set({ state: 'todo' }).where(and(eq(jkaiPlanStep.id, stepId), eq(jkaiPlanStep.state, 'waiting')));
  });
  await heDid(plan, 'answer', `You said yes to the exact words: ${step.title}`);
  await wakeRunner();
  return mustLoad(id);
}

/** His words to the question a plan asked. */
export async function answerStep(id: string, stepId: string, text: string, version?: string): Promise<PlanView> {
  const words = text.trim().slice(0, 2000);
  if (!words) throw new PlanError(400, 'Say something in answer.');
  const { plan, steps } = await asRead(id, version);
  const detail = detailOf(plan);
  if (plan.state !== 'waiting' || detail.asks?.step !== stepId || detail.asks.kind !== 'words' || !steps.some((s) => s.id === stepId)) {
    throw new PlanError(409, 'That question has already been answered.');
  }
  const now = new Date();
  await db.transaction(async (tx) => {
    moved(await tx.update(jkaiPlan).set({ state: 'running', detail: { ...detail, asks: null }, updatedAt: now }).where(stillAsRead(plan, 'waiting')).returning({ id: jkaiPlan.id }));
    await tx
      .update(jkaiPlanStep)
      .set({ state: 'done', result: { answer: words }, endedAt: now })
      .where(and(eq(jkaiPlanStep.id, stepId), eq(jkaiPlanStep.state, 'waiting')));
  });
  await heDid(plan, 'answer', `${detail.asks.text} You said: ${words}`);
  await wakeRunner();
  return mustLoad(id);
}

export async function declinePlan(id: string, version?: string): Promise<PlanView> {
  const { plan } = await asRead(id, version);
  if (plan.state !== 'offered') throw new PlanError(409, ANSWERED);
  const now = new Date();
  moved(
    await db
      .update(jkaiPlan)
      .set({ state: 'declined', detail: { ...detailOf(plan), declined: 'him' }, endedAt: now, updatedAt: now })
      .where(stillAsRead(plan, 'offered'))
      .returning({ id: jkaiPlan.id }),
  );
  // In the record, and not as something he did for it (`silenceOf`).
  await noteOnAmbition(plan, 'answer', `You said not now to: ${plan.title}`);
  return mustLoad(id);
}

/**
 * Nothing after this runs. A step in hand is left to finish, or to be marked
 * unsure by the runner. Stopping is always safe, so it needs no version.
 */
export async function stopPlan(id: string): Promise<PlanView> {
  const kept = await keptPlan(id);
  if (!kept) throw new PlanError(404, GONE);
  const { plan } = kept;
  const now = new Date();
  const rows = await db.transaction((tx) => stopPlansIn(tx, eq(jkaiPlan.id, id), now));
  if (!rows.length) throw new PlanError(409, 'That plan has already finished.');
  const { runId } = detailOf(plan);
  if (runId) await endRun(runId, { state: 'stopped', detail: 'You stopped it' });
  if (plan.approvedAt) await heDid(plan, 'state', `You stopped: ${plan.title}`);
  else await noteOnAmbition(plan, 'state', `You stopped: ${plan.title}`);
  return mustLoad(id);
}

/** He has seen that it stopped part way: it leaves the list. */
export async function seePlan(id: string): Promise<void> {
  await db
    .update(jkaiPlan)
    .set({ detail: sql`${jkaiPlan.detail} || '{"seen":true}'::jsonb`, updatedAt: new Date() })
    .where(and(eq(jkaiPlan.id, id), eq(jkaiPlan.state, 'failed')));
}

/** Offers nobody answered go quiet. Silence is never a yes. */
export async function lapseOffers(now = new Date()): Promise<number> {
  const rows = await db
    .update(jkaiPlan)
    .set({ state: 'declined', detail: sql`${jkaiPlan.detail} || '{"declined":"time"}'::jsonb`, lastError: WENT_QUIET, endedAt: now, updatedAt: now })
    .where(and(eq(jkaiPlan.state, 'offered'), lte(jkaiPlan.expiresAt, now)))
    .returning({ id: jkaiPlan.id, ambitionId: jkaiPlan.ambitionId, title: jkaiPlan.title });
  for (const r of rows) await noteOnAmbition(r, 'state', `${r.title} ${WENT_QUIET}`);
  return rows.length;
}

// ── Words written when a step comes up ──────────────────────────────────────

/**
 * Freeze the arguments of a step this worker holds and make them part of what a
 * yes covers: both at once, or neither. False when the step is no longer its own.
 */
export async function writeWords(planId: string, stepId: string, worker: string, words: { args: Record<string, unknown>; serious: Serious | null; tier: Pick<ToolTier, 'effect' | 'confirm'>; named: string | null }): Promise<boolean> {
  return db.transaction(async (tx) => {
    const kept = await keptPlan(planId, tx);
    const step = kept?.steps.find((s) => s.id === stepId);
    if (!kept || !step) return false;
    const set = { args: words.args, argsHash: principalArgsHash(step.tool!, words.args), serious: words.serious };
    const mine = await tx
      .update(jkaiPlanStep)
      .set(set)
      .where(and(eq(jkaiPlanStep.id, stepId), eq(jkaiPlanStep.state, 'running'), eq(jkaiPlanStep.leaseBy, worker), isNull(jkaiPlanStep.argsHash)))
      .returning({ id: jkaiPlanStep.id });
    if (!mine.length) return false;
    const before = detailOf(kept.plan);
    const add = { tiers: { ...before.tiers, [stepId]: words.tier }, named: { ...before.named, ...(words.named ? { [stepId]: words.named } : {}) } };
    const detail: PlanDetail = { ...before, ...add };
    const hash = hashOf(kept.plan, detail, kept.steps.map((s) => (s.id === stepId ? { ...s, ...set } : s)));
    await tx
      .update(jkaiPlan)
      .set({ specHash: hash, detail: sql`${jkaiPlan.detail} || ${JSON.stringify(add)}::jsonb`, updatedAt: new Date() })
      .where(eq(jkaiPlan.id, planId));
    return true;
  });
}
