// src/lib/brain/flows.server.ts
//
// The ONE file here that knows the workflows made for an ambition: which they
// are, how they stand, what they have found, and what becomes of them when he
// rests or ends it.
//
// One is made for an ambition when a plan of that ambition's built it. That is
// read from the record of what jkai did (`jkai_act`), so nothing is kept twice.
// A workflow a plan only changed was there before, and is not counted.

import { and, desc, eq, inArray, isNotNull, isNull, sql } from 'drizzle-orm';
import { db } from '$lib/db';
import { jkaiAct, jkaiAmbition, workflowAuditLog, workflowNodes, workflowRuns, workflowSchedules, workflows } from '$lib/db/schema';
import { ownerActionPrincipal, unattendedPrincipal } from '$lib/tools/in-process-principal';
import { loadToolRegistry } from '$lib/tools/load-registry';
import { canvasSlug, wentWrong, workflowHref, workflowTitle } from '$lib/workflows-client/day';
import { timingWords } from '$lib/workflows-client/timing';
import { restedItself, type Under } from './ambitions';
import type { FlowView } from './types';

const errMsg = (err: unknown) => (err instanceof Error ? err.message : String(err));
const BUILDERS = ['workflow_generate', 'monitor_create'];
const MOST = 8;

/** One as it stands. `timed`: a schedule starts it, so it can be switched off from here. */
type Flow = FlowView & { timed: boolean };

/** The workflows made for an ambition that are still there, newest first. */
export async function flowsFor(ambitionId: string): Promise<FlowView[]> {
  return (await everyFlow(ambitionId)).slice(0, MOST).map(({ timed: _timed, ...view }) => view);
}

async function everyFlow(ambitionId: string): Promise<Flow[]> {
  const acts = await db
    .select({ id: jkaiAct.workflowId })
    .from(jkaiAct)
    .where(and(eq(jkaiAct.ambitionId, ambitionId), inArray(jkaiAct.tool, BUILDERS), isNotNull(jkaiAct.workflowId), sql`${jkaiAct.args} ->> 'workflowId' is null`))
    .orderBy(desc(jkaiAct.at));
  const ids = [...new Set(acts.map((a) => a.id!))];
  if (!ids.length) return [];
  const [rows, schedules, runs, keywords] = await Promise.all([
    db.select({ id: workflows.id, name: workflows.name, description: workflows.description, trigger: workflows.trigger }).from(workflows).where(inArray(workflows.id, ids)),
    db.select().from(workflowSchedules).where(inArray(workflowSchedules.workflowId, ids)),
    db
      .selectDistinctOn([workflowRuns.workflowId], { workflowId: workflowRuns.workflowId, status: workflowRuns.status, at: workflowRuns.startedAt })
      .from(workflowRuns)
      .where(and(inArray(workflowRuns.workflowId, ids), eq(workflowRuns.mode, 'live'), isNull(workflowRuns.parentRunId)))
      .orderBy(workflowRuns.workflowId, desc(workflowRuns.startedAt)),
    db.select({ workflowId: workflowNodes.workflowId, config: workflowNodes.config }).from(workflowNodes).where(and(inArray(workflowNodes.workflowId, ids), eq(workflowNodes.type, 'whatsapp-trigger'))),
  ]);
  return ids.flatMap((id) => {
    const w = rows.find((r) => r.id === id);
    if (!w) return [];
    const s = schedules.find((r) => r.workflowId === id);
    const run = runs.find((r) => r.workflowId === id);
    // A message or a web address starts it, and there is no schedule to look at.
    const start = (w.trigger ?? {}) as { type?: unknown; held?: unknown };
    const word = keywords.find((k) => k.workflowId === id);
    const other = word ? `When a WhatsApp message says “${String((word.config as { keyword?: unknown } | null)?.keyword ?? '')}”` : start.type === 'webhook' ? timingWords(start) : null;
    return [{
      id,
      title: workflowTitle(w.name, w.description),
      timed: !!s,
      on: s ? s.enabled === true : !!other && start.held !== true,
      when: s ? timingWords(s.config) : (other ?? timingWords(null)),
      next: s?.enabled ? (s.nextRunAt?.toISOString() ?? null) : null,
      lastAt: run?.at?.toISOString() ?? null,
      wrong: !!run && wentWrong({ lastStatus: run.status, running: run.status === 'running' }),
      href: workflowHref(canvasSlug(w.name)),
    }];
  });
}

export interface FlowCard {
  /** "W1", what a finding may cite. */
  id: string;
  text: string;
  href: string;
}

const READ_MOST = 4;
const CARD_MOST = 3500;

/**
 * What each has done lately, in the words its own history uses. Partly written
 * by strangers and partly his own things, so it goes to the part of a look that
 * has no tools, and nowhere else.
 */
export async function flowCards(flows: readonly FlowView[]): Promise<FlowCard[]> {
  if (!flows.length) return [];
  const { executeTool } = await loadToolRegistry();
  return Promise.all(
    flows.slice(0, READ_MOST).map(async (f, i) => {
      const r = await executeTool('workflow_history', { workflowId: f.id, limit: 10 }, { emit: () => {}, principal: unattendedPrincipal('jkai-look', ['workflow_history'], 'heartbeat'), principalId: 'owner' })
        .catch((err) => ({ success: false, error: errMsg(err), data: undefined }));
      if (!r.success) console.error('[brain] what a workflow found was not read:', r.error);
      const said = r.success ? JSON.stringify((r.data as { runs?: unknown })?.runs ?? []).slice(0, CARD_MOST) : 'Its history could not be read this time.';
      return { id: `W${i + 1}`, href: f.href, text: `${f.title} (workflowId ${f.id}). ${f.on ? 'Switched on' : 'Switched off'}. ${f.when}. Its last runs, newest first: ${said}` };
    }),
  );
}

export interface Switched {
  title: string;
  ok: boolean;
  /** Why it is still on, when it is something he can act on. */
  why?: string;
  /** The act that can be taken back. */
  act: number | null;
}

/** Marks an act as this file's own, so waking an ambition brings back exactly what resting it stopped. */
const PAUSED = 'ambition-paused';
/** The same, once waking has had its go at putting it back. */
const TRIED = 'ambition-paused-tried';

const OUT = { resting: 'Rest it', met: 'It is done', dropped: 'Let it go' } as const;

/**
 * He rested or ended it, so what was made for it stops too. Each is switched off,
 * never deleted, and can be put back. `still`: whether that is still what he wants.
 * `only`: one workflow, when just that one changed.
 */
export async function switchOffFor(ambitionId: string, state: keyof typeof OUT, still: () => Promise<boolean> = async () => true, only?: string): Promise<Switched[]> {
  const on = (await everyFlow(ambitionId)).filter((f) => f.on && (!only || f.id === only));
  if (!on.length) return [];
  // One on again since an earlier rest stopped it is stopped by this one now, and waking takes back only this.
  const again = and(inArray(jkaiAct.workflowId, on.map((f) => f.id)), eq(jkaiAct.ambitionId, ambitionId), inArray(jkaiAct.purpose, [PAUSED, TRIED]));
  await db.update(jkaiAct).set({ undo: null }).where(and(again, isNull(jkaiAct.undoneAt), isNotNull(jkaiAct.undo)));
  const { executeTool } = await loadToolRegistry();
  const out: Switched[] = [];
  for (const f of on) {
    if (!(await still())) break;
    if (!f.timed) {
      out.push({ title: f.title, ok: false, act: null, why: `${f.when}, and that can only be switched off on its own page` });
      continue;
    }
    const r = await executeTool(
      'workflow_update_schedule',
      { workflowId: f.id, enabled: false, reason: 'The ambition it was made for is no longer being worked at.', hisWords: OUT[state] },
      { emit: () => {}, principal: ownerActionPrincipal(PAUSED), brain: { ambitionId }, deadline: Date.now() + 60_000 },
    ).catch((err) => ({ success: false, error: errMsg(err) }));
    if (!r.success) console.error('[brain] a workflow not switched off with its ambition:', r.error);
    const [act] = r.success
      ? await db.select({ id: jkaiAct.id }).from(jkaiAct).where(and(eq(jkaiAct.ambitionId, ambitionId), eq(jkaiAct.workflowId, f.id), eq(jkaiAct.purpose, PAUSED), eq(jkaiAct.state, 'done'))).orderBy(desc(jkaiAct.id)).limit(1)
      : [];
    out.push({ title: f.title, ok: r.success, act: act?.id ?? null });
  }
  return out;
}

/**
 * The acts that stopped them when he rested it, for waking it to take back.
 * `since`: when it runs has been changed after that, so how it stands now is
 * somebody's choice and waking it leaves it alone. `untried`: only those it has not tried yet.
 */
export async function pausedFor(ambitionId: string, o: { untried?: boolean } = {}): Promise<Array<{ act: number; title: string; since: boolean }>> {
  const since = sql<boolean>`exists (select 1 from ${workflowAuditLog} l where l.workflow_id = ${jkaiAct.workflowId} and l.entity in ('trigger', 'schedule') and l.at > ${jkaiAct.endedAt} + interval '5 seconds')`;
  const rows = await db
    .select({ act: jkaiAct.id, name: workflows.name, description: workflows.description, since })
    .from(jkaiAct)
    .innerJoin(workflows, eq(workflows.id, jkaiAct.workflowId))
    .where(and(eq(jkaiAct.ambitionId, ambitionId), inArray(jkaiAct.purpose, o.untried ? [PAUSED] : [PAUSED, TRIED]), eq(jkaiAct.state, 'done'), isNotNull(jkaiAct.undo), isNull(jkaiAct.undoneAt)))
    .orderBy(jkaiAct.id);
  return rows.map((r) => ({ act: r.act, title: workflowTitle(r.name, r.description), since: r.since }));
}

/** Waking has had its go at this one. It is not tried again by itself, only when he wakes the ambition again or presses Undo. */
export async function triedToWake(act: number): Promise<void> {
  await db.update(jkaiAct).set({ purpose: TRIED }).where(eq(jkaiAct.id, act));
}

/** Ambitions he has woken with something still off that waking never got to. */
export async function halfAwake(): Promise<string[]> {
  const rows = await db
    .selectDistinct({ id: jkaiAmbition.id })
    .from(jkaiAct)
    .innerJoin(jkaiAmbition, eq(jkaiAmbition.id, jkaiAct.ambitionId))
    .where(and(eq(jkaiAmbition.state, 'active'), eq(jkaiAct.purpose, PAUSED), eq(jkaiAct.state, 'done'), isNull(jkaiAct.undoneAt), isNotNull(jkaiAct.undo)));
  return rows.map((r) => r.id);
}

/** Made for an ambition he has rested or ended, so nothing but waking that switches it on. */
export async function stoppedWithIt(workflowId: string): Promise<boolean> {
  const rows = await db
    .select({ state: jkaiAmbition.state, under: jkaiAmbition.under })
    .from(jkaiAct)
    .innerJoin(jkaiAmbition, eq(jkaiAmbition.id, jkaiAct.ambitionId))
    .where(and(eq(jkaiAct.workflowId, workflowId), inArray(jkaiAct.tool, BUILDERS), sql`${jkaiAct.args} ->> 'workflowId' is null`));
  return rows.length > 0 && rows.every((r) => r.state !== 'active' && !restedItself({ state: r.state, under: (r.under ?? {}) as Under }));
}
