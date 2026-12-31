/**
 * Adopting research runs that lost their worker.
 *
 * Instant, Scan and Brief run inside one process and `startResearch` is
 * fire-and-forget, so a release landing mid-run would otherwise leave the run in
 * a live status for ever. A run that has gone quiet is started again.
 *
 * Two kinds of run are never adopted. Step-engine runs (`engine = 'steps'`) are
 * claimed step by step by their own queue. Deep runs made by the old phase chain
 * cannot be continued, so they are marked failed with the reason.
 *
 * Liveness is decided by `heartbeatAt`, written explicitly by a running worker.
 * It is NOT derived by subtracting `updatedAt`: a row touched by an unrelated
 * write would read as alive, and a worker sitting inside one long LLM call
 * would read as dead.
 */
import { db } from '$lib/db';
import { researchSessions } from '$lib/db/schema';
import { and, eq, inArray, isNull, lt, ne, or } from 'drizzle-orm';
import { startResearch, isRunning, OLD_ENGINE_GONE } from './worker';

/**
 * How quiet a session must be before another process may adopt it.
 *
 * Comfortably longer than the worker's 10s heartbeat interval, so ordinary
 * scheduling jitter or a slow query never looks like death — but short enough
 * that a redeploy resumes within a minute rather than leaving a user staring at
 * a frozen page.
 */
export const STALE_AFTER_MS = 90_000;

/**
 * How often to look for stranded runs.
 *
 * Comfortably longer than `STALE_AFTER_MS`, so a sweep never races the very
 * threshold it is testing, and short enough that a lost worker costs minutes
 * rather than waiting for whenever the next deploy happens to land.
 *
 * The sweep used to run ONCE, thirty seconds after boot — which is inside the
 * ninety-second staleness window, so a run that was beating right up to the
 * restart was always too fresh to adopt and nothing ever looked again.
 */
export const RESUME_SWEEP_INTERVAL_MS = 120_000;

// 'phase2', 'phase3' and 'post_processing' only exist on rows from the old phase chain.
const NON_TERMINAL = ['phase1', 'phase2', 'phase3', 'post_processing'];

export interface ResumeResult {
  adopted: string[];
  skipped: number;
}

/**
 * Start one Instant, Scan or Brief run again. The single path used by both the
 * sweep and the Resume button.
 */
export async function resumeSession(sessionId: string): Promise<{ ok: boolean; reason?: string }> {
  if (isRunning(sessionId)) return { ok: false, reason: 'This run is already going.' };

  const [row] = await db
    .select({ status: researchSessions.status, depth: researchSessions.depth, engine: researchSessions.engine })
    .from(researchSessions)
    .where(eq(researchSessions.id, sessionId))
    .limit(1);

  if (!row) return { ok: false, reason: 'No such research run.' };
  if (row.engine !== 'classic') return { ok: false, reason: 'This run is worked step by step and is not restarted this way.' };
  if (row.status === 'complete') return { ok: false, reason: 'This run already finished.' };
  if (row.depth === 'investigation') return { ok: false, reason: OLD_ENGINE_GONE };

  await db
    .update(researchSessions)
    .set({
      status: 'phase1',
      stopRequestedAt: null,
      resumedAt: new Date(),
      heartbeatAt: new Date(),
      // The old failure no longer describes the run, and leaving it there put a
      // red error line above a working page.
      errorMessage: null,
    })
    .where(eq(researchSessions.id, sessionId));

  startResearch(sessionId);
  return { ok: true };
}

/**
 * Find runs nobody is working on and start them again.
 *
 * A `draft` run is included: it means the row was created but its worker never
 * started, which is exactly what a crash between INSERT and `startResearch`
 * leaves behind.
 */
export async function resumeStrandedSessions(now = Date.now()): Promise<ResumeResult> {
  const cutoff = new Date(now - STALE_AFTER_MS);

  const candidates = await db
    .select({ id: researchSessions.id, status: researchSessions.status })
    .from(researchSessions)
    .where(
      and(
        eq(researchSessions.engine, 'classic'),
        ne(researchSessions.depth, 'investigation'),
        inArray(researchSessions.status, [...NON_TERMINAL, 'draft']),
        // Never seen a heartbeat, or not for a while.
        or(isNull(researchSessions.heartbeatAt), lt(researchSessions.heartbeatAt, cutoff)),
        // Don't adopt a session created seconds ago — its worker may still be
        // booting and has not written its first beat yet.
        lt(researchSessions.createdAt, cutoff),
        // Somebody asked it to stop before it died.
        isNull(researchSessions.stopRequestedAt),
      ),
    )
    .limit(25);

  const adopted: string[] = [];
  let skipped = 0;

  for (const session of candidates) {
    const outcome = await resumeSession(session.id);
    if (!outcome.ok) {
      // Almost always "already running" — `isRunning` is process-local and
      // authoritative for whether this node owns the session.
      skipped++;
      continue;
    }
    console.log(`[deepdive] adopting stranded session ${session.id} (was ${session.status})`);
    adopted.push(session.id);
  }

  return { adopted, skipped };
}

/**
 * Close the old deep runs nobody is working on, paused ones included: the engine
 * that could continue them is gone.
 */
export async function retireOldInvestigations(now = Date.now()): Promise<number> {
  const cutoff = new Date(now - STALE_AFTER_MS);
  const rows = await db
    .update(researchSessions)
    .set({ status: 'failed', completedAt: new Date(), errorMessage: OLD_ENGINE_GONE, resumeFrom: null })
    .where(
      and(
        eq(researchSessions.engine, 'classic'),
        eq(researchSessions.depth, 'investigation'),
        inArray(researchSessions.status, [...NON_TERMINAL, 'draft', 'paused']),
        or(isNull(researchSessions.heartbeatAt), lt(researchSessions.heartbeatAt, cutoff)),
        lt(researchSessions.createdAt, cutoff),
      ),
    )
    .returning({ id: researchSessions.id });
  return rows.length;
}

/**
 * Close out sessions too old to be worth resuming.
 *
 * Without this, the seven historic strays would be adopted on the next boot and
 * re-run research on questions asked four months ago — spending real money to
 * finish something nobody is waiting for. Anything older than the cutoff is
 * marked failed with an honest reason instead.
 *
 * The liveness clause is built with `or()`, NOT a raw `sql` fragment containing
 * OR. Drizzle's `and()` parenthesises the conjunction as a whole but splices
 * each operand in as written, so
 *
 *     and(A, B, sql`C OR D`)   →   (A and B and C OR D)
 *
 * and AND binds tighter than OR, which reads as `(A and B and C) OR D`. `D`
 * alone is "has a heartbeat older than a day", which matches **completed** runs
 * — so this UPDATE would have stamped finished research as
 * "Abandoned — its worker was lost". It had not fired yet only because the two
 * completed production rows carrying a heartbeat were both younger than the
 * cutoff on the day it was found.
 */
export async function retireAncientSessions(maxAgeMs = 24 * 60 * 60 * 1000): Promise<number> {
  const cutoff = new Date(Date.now() - maxAgeMs);
  const rows = await db
    .update(researchSessions)
    .set({
      status: 'failed',
      completedAt: new Date(),
      errorMessage: 'Abandoned — its worker was lost and the run was too old to resume',
    })
    .where(
      and(
        eq(researchSessions.engine, 'classic'),
        inArray(researchSessions.status, NON_TERMINAL),
        lt(researchSessions.createdAt, cutoff),
        or(isNull(researchSessions.heartbeatAt), lt(researchSessions.heartbeatAt, cutoff)),
      ),
    )
    .returning({ id: researchSessions.id });

  if (rows.length) {
    console.log(`[deepdive] retired ${rows.length} abandoned research session(s)`);
  }
  return rows.length;
}

/**
 * Boot hook: retire the ancient, adopt the recent.
 *
 * Order matters — retiring first stops a months-old session being adopted and
 * charged to the current bill.
 */
export async function runResumeSweep(): Promise<ResumeResult> {
  try {
    await retireOldInvestigations();
  } catch (err) {
    console.error('[deepdive] retiring old deep runs failed:', err);
  }
  try {
    await retireAncientSessions();
  } catch (err) {
    console.error('[deepdive] retiring abandoned sessions failed:', err);
  }
  try {
    return await resumeStrandedSessions();
  } catch (err) {
    console.error('[deepdive] resume sweep failed:', err);
    return { adopted: [], skipped: 0 };
  }
}
