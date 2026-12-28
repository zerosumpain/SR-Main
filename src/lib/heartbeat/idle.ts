// src/lib/heartbeat/idle.ts
//
// The spare-cycle idle gate: has the owner said anything to jkai recently?
//
// Every background activity that spends model budget asks this before it runs
// (and the nightly self-improve and doctor runs ask again between phases). It
// used to live in `$lib/selfimprove/run`, so ten heartbeat activities imported
// the whole self-improve pipeline's module graph to read one row. It belongs to
// the heartbeat, which owns "when is it safe to spend spare cycles".
//
// Deliberately dependency-light — the db and the schema, nothing else — so any
// module can reach it without dragging a feature in. `$lib/selfimprove` and
// `$lib/workflowdoctor` do NOT import it: the heartbeat already imports both of
// them, so they take the gate as an injected function (`isUserActive` on
// `runImprovementNow` / `runDoctorNow`) rather than closing a module cycle.

import { and, eq, gte } from 'drizzle-orm';
import { db } from '$lib/db';
import { heartbeatPulses, orchestratorChats } from '$lib/db/schema';

/** The default window: an hour since the owner's last chat message. */
export const DEFAULT_IDLE_WINDOW_MS = 60 * 60 * 1000;

/** True if the user chatted (orchestrator_chats role=user) within `withinMs`. */
export async function isUserActive(withinMs: number = DEFAULT_IDLE_WINDOW_MS): Promise<boolean> {
  try {
    const since = new Date(Date.now() - withinMs);
    const rows = await db
      .select({ id: orchestratorChats.id })
      .from(orchestratorChats)
      .where(and(eq(orchestratorChats.role, 'user'), gte(orchestratorChats.createdAt, since)))
      .limit(1);
    return rows.length > 0;
  } catch (err) {
    // Fail CLOSED: if we cannot tell whether the user is active, assume they are
    // and skip the run. A DB hiccup must never cause a background loop to spend
    // LLM budget while the user is in fact using the site.
    console.error('[heartbeat] idle check failed — treating user as active:', err instanceof Error ? err.message : String(err));
    return true;
  }
}

/** An hourly job run by a clock is a few seconds early as often as late, so this is under the hour. */
export const PATIENCE_MS = 50 * 60 * 1000;

/**
 * True if a run should wait for a quieter moment: he has just written to jkai,
 * and the last run that did its work is recent enough to wait. Waiting has an
 * end. On an afternoon of chatting, `isUserActive` alone held every look for
 * hours (John, 2026-12-25).
 */
export async function shouldWait(actionId: string, withinMs: number, patienceMs = PATIENCE_MS): Promise<boolean> {
  if (!(await isUserActive(withinMs))) return false;
  try {
    const recent = await db
      .select({ id: heartbeatPulses.id })
      .from(heartbeatPulses)
      .where(and(eq(heartbeatPulses.actionId, actionId), eq(heartbeatPulses.outcome, 'ok'), gte(heartbeatPulses.ts, new Date(Date.now() - patienceMs))))
      .limit(1);
    return recent.length > 0;
  } catch (err) {
    console.error('[heartbeat] last run not read, waiting:', err instanceof Error ? err.message : String(err));
    return true;
  }
}
