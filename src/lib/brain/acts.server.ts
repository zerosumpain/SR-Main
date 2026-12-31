// src/lib/brain/acts.server.ts
//
// Every change made through a tool, written before it is tried and after
// (`jkai_act`). `executeTool` calls this for every call that is not a plain read,
// so chat, the heartbeat, plans and the bridge all leave the same record.
//
// A record that cannot be written must not stop the owner when he is there. With
// nobody there, no record means no act: `executeTool` refuses the call.
//
// The tool registry imports this file, so nothing here imports the registry: it
// hands over the way to run an undo instead (`runUndoWith`).

import { and, desc, eq, gte, isNull } from 'drizzle-orm';
import { db } from '$lib/db';
import { jkaiAct, jkaiPlan, jkaiPlanStep } from '$lib/db/schema';
import { noteTakenBack } from './ambitions.server';
import { didWords } from './did';
import { scrub } from './scrub';
import type { ActLine } from './types';
import type { Undo } from './undo';

const why = (err: unknown) => (err instanceof Error ? err.message : String(err)).slice(0, 300);

/** The ambition and plan step a call serves, for the record. A label, never a grant. */
export interface BrainTag {
  ambitionId?: string;
  planId?: string;
  stepId?: string;
}

// Added from here rather than in `registry-internal.ts`, which SR-Jkai-Core and
// SR-Workflows carry byte for byte: only Main does anything for a plan.
declare module '$lib/tools/registry-internal' {
  interface ToolExecContext {
    /** Set by in-process callers only; the invoke route never fills it from a request body. */
    brain?: BrainTag;
  }
}

interface Said {
  success: boolean;
  data?: unknown;
  error?: string;
}

/** Runs one call as the owner pressing a button. Set by the tool registry when it loads. */
let runUndo: ((tool: string, args: Record<string, unknown>) => Promise<Said>) | null = null;
export function runUndoWith(run: NonNullable<typeof runUndo>): void {
  runUndo = run;
}

export async function beginAct(o: {
  tool: string;
  effect: string;
  /** As `normalisePrincipal` gives it: who is asking, and whether he is there. */
  principal: { principalId: string; via: string; attended: boolean; purpose?: string; jobId?: string };
  args: Record<string, unknown>;
  ctx?: { conversationId?: string; jobId?: string; brain?: BrainTag };
}): Promise<number | null> {
  try {
    const p = o.principal;
    const [row] = await db
      .insert(jkaiAct)
      .values({
        tool: o.tool,
        effect: o.effect,
        via: p.via,
        purpose: p.purpose ?? null,
        attended: p.attended,
        principalId: p.principalId,
        ambitionId: o.ctx?.brain?.ambitionId ?? null,
        planId: o.ctx?.brain?.planId ?? null,
        stepId: o.ctx?.brain?.stepId ?? null,
        conversationId: o.ctx?.conversationId ?? null,
        jobId: p.jobId ?? o.ctx?.jobId ?? null,
        args: scrub(o.args) as Record<string, unknown>,
      })
      .returning({ id: jkaiAct.id });
    return row?.id ?? null;
  } catch (err) {
    console.error(`[brain] the call to ${o.tool} not recorded:`, why(err));
    return null;
  }
}

export async function endAct(id: number, o: { ok: boolean; said: string; undo?: Undo | null; workflowId?: string | null }): Promise<void> {
  try {
    await db
      .update(jkaiAct)
      .set({ state: o.ok ? 'done' : 'failed', said: o.said.slice(0, 300), undo: o.undo ?? null, workflowId: o.workflowId ?? null, endedAt: new Date() })
      .where(eq(jkaiAct.id, id));
  } catch (err) {
    console.error('[brain] the end of a call not recorded:', why(err));
  }
}

/** A result in one line, for the record. */
export function saidOf(result: Said): string {
  if (!result?.success) return result?.error ?? 'It failed';
  const data = (result.data ?? {}) as { message?: unknown; summary?: unknown };
  return [data.message, data.summary].find((v): v is string => typeof v === 'string' && !!v.trim()) ?? 'Done';
}

const LIST_DAYS = 30;
const LIST_MOST = 100;

/** What it did for him that worked, newest first. A read of the record, not of the tools' own answers. */
export async function actsDone(since: Date, most = LIST_MOST): Promise<ActLine[]> {
  const rows = await db
    .select({ act: jkaiAct, step: jkaiPlanStep.title, proof: jkaiPlanStep.proof, plan: jkaiPlan.title })
    .from(jkaiAct)
    .leftJoin(jkaiPlanStep, eq(jkaiPlanStep.id, jkaiAct.stepId))
    .leftJoin(jkaiPlan, eq(jkaiPlan.id, jkaiAct.planId))
    .where(and(gte(jkaiAct.at, since), eq(jkaiAct.state, 'done')))
    .orderBy(desc(jkaiAct.at), desc(jkaiAct.id))
    // Its own housekeeping is in the record too, and is left out below.
    .limit(most * 4);
  return rows
    .flatMap(({ act, step, proof, plan }) => {
      const text = didWords(act.tool, act.args as Record<string, unknown>);
      if (!text) return [];
      return [{
        id: act.id,
        at: act.at.toISOString(),
        text: step ?? text,
        proof,
        href: act.ambitionId ? `/jkai/ambitions/${act.ambitionId}` : act.conversationId ? `/jkai?c=${act.conversationId}` : null,
        plan: act.planId && plan ? { id: act.planId, title: plan } : null,
        ambitionId: act.ambitionId,
        undo: !!act.undo && !act.undoneAt,
        undone: !!act.undoneAt,
      }];
    })
    .slice(0, most);
}
export const actsPage = async (now = new Date()): Promise<{ acts: ActLine[] }> => ({ acts: await actsDone(new Date(now.getTime() - LIST_DAYS * 86_400_000)) });

/** He pressed Undo. Claimed first, so two presses cannot take it back twice. `quiet` leaves the noting of it to the caller. */
export async function takeBack(actId: number, o: { quiet?: boolean } = {}): Promise<{ ok: true; said: string } | { ok: false; reason: string; already?: true }> {
  const [act] = await db.select().from(jkaiAct).where(eq(jkaiAct.id, actId)).limit(1);
  if (!act) return { ok: false, reason: 'There is no record of that.' };
  if (act.undoneAt) return { ok: false, reason: 'That has already been taken back.', already: true };
  const undo = act.undo as Undo | null;
  if (act.state !== 'done' || !undo) return { ok: false, reason: 'That cannot be taken back from here.' };

  if (!runUndo) return { ok: false, reason: 'It cannot be taken back just now.' };
  const claimed = await db
    .update(jkaiAct)
    .set({ undoneAt: new Date() })
    .where(and(eq(jkaiAct.id, actId), isNull(jkaiAct.undoneAt)))
    .returning({ id: jkaiAct.id });
  if (!claimed.length) return { ok: false, reason: 'That has already been taken back.', already: true };

  const result = await runUndo(undo.tool, undo.args).catch((err): Said => ({ success: false, error: why(err) }));
  if (result.success) {
    const { ambitionId } = act;
    // It has been taken back whether or not that could be written down.
    if (ambitionId && !o.quiet) await noteTakenBack({ ...act, ambitionId }).catch((err) => console.error('[brain] what was taken back not noted:', why(err)));
    return { ok: true, said: 'Taken back.' };
  }
  await db.update(jkaiAct).set({ undoneAt: null }).where(eq(jkaiAct.id, actId));
  // What a tool says for him, where it has it: an error is written for a model.
  const plain = (result.data as { plain?: unknown } | undefined)?.plain;
  return { ok: false, reason: `It could not be taken back: ${typeof plain === 'string' && plain ? plain : (result.error ?? 'no reason was given')}` };
}
