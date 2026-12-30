import { EventEmitter } from 'events';
import { db } from '$lib/db';
import { researchSessions } from '$lib/db/schema';
import type { ResearchSession } from '$lib/db/schema';
import { eq } from 'drizzle-orm';
import type { SSEEvent, SessionStats, SessionStatus } from './types';
import { coerceDepth, depthPreset } from './depth';
import { withActivity } from '$lib/context/activity';
import { createBudget, NO_BUDGET } from './budget';
import { runInstant, runScan } from './fast';
import { runBrief } from './brief';
import { runWithResearchMeter } from '$lib/context/research-meter';

/** Said of any deep run the retired phase chain would have had to carry on. */
export const OLD_ENGINE_GONE =
  'This deep run belongs to the old engine, which has been replaced. Start it again as a new run.';

// In-memory map of active session emitters
const activeEmitters = new Map<string, EventEmitter>();
const stopSignals = new Map<string, boolean>();
const abortControllers = new Map<string, AbortController>();

export function getEmitter(sessionId: string): EventEmitter {
  let emitter = activeEmitters.get(sessionId);
  if (!emitter) {
    emitter = new EventEmitter();
    emitter.setMaxListeners(20);
    activeEmitters.set(sessionId, emitter);
  }
  return emitter;
}

/**
 * Guaranteed emitter accessor for callers that may run AFTER a session's
 * 30s post-completion cleanup has torn the emitter down (e.g. on-demand
 * synthesis on a completed session). Re-creates the emitter if absent so
 * the SSE stream keeps flowing; returns the existing one for live sessions.
 */
export function ensureEmitter(sessionId: string): EventEmitter {
  return getEmitter(sessionId);
}

export function emit(sessionId: string, event: SSEEvent): void {
  const emitter = activeEmitters.get(sessionId);
  if (emitter) {
    emitter.emit('event', event);
  }
}

export function emitLog(sessionId: string, icon: string, message: string): void {
  emit(sessionId, {
    type: 'log',
    message: `${icon}  ${message}`,
    data: { icon, timestamp: Date.now() },
  });
}

export function emitStats(sessionId: string, stats: SessionStats): void {
  emit(sessionId, { type: 'stats', data: stats as unknown as Record<string, unknown> });
}

export function emitStatus(sessionId: string, status: SessionStatus): void {
  emit(sessionId, { type: 'status', data: { status } });
}

export function shouldStop(sessionId: string): boolean {
  return stopSignals.get(sessionId) === true;
}

/**
 * Whether THIS process is currently running the session.
 *
 * Process-local by design: it answers "should I start work" for the node that
 * asks, and a second node must be free to reach its own conclusion. Durable
 * cross-process liveness is what `heartbeatAt` is for.
 */
export function isRunning(sessionId: string): boolean {
  return abortControllers.has(sessionId);
}

export function requestStop(sessionId: string): void {
  stopSignals.set(sessionId, true);
  // Abort any in-flight HTTP requests
  const ac = abortControllers.get(sessionId);
  if (ac) ac.abort();
}

export function getAbortSignal(sessionId: string): AbortSignal | undefined {
  return abortControllers.get(sessionId)?.signal;
}

/** Throws if session has been stopped — call this between async operations */
export function throwIfStopped(sessionId: string): void {
  if (shouldStop(sessionId)) {
    const err = new Error('Research stopped');
    err.name = 'AbortError';
    throw err;
  }
}

/** Runs no longer have phases to skip. `/api/deepdive/[id]` still calls this until the desk goes. */
export function requestSkipPhase(_sessionId: string): void {}

/**
 * Worker heartbeat.
 *
 * Liveness is written EXPLICITLY, never derived by subtracting `updatedAt`: a
 * row touched by an unrelated write would read as alive, and a worker sitting
 * inside one long LLM call would read as dead. Only a running worker calls
 * this, so a stale `heartbeatAt` means exactly one thing — nobody is working on
 * this session — which is what lets the resume sweep adopt it safely.
 *
 * Throttled, because the natural call sites are inside per-source loops and a
 * write per source would be hundreds of pointless UPDATEs on a long run.
 */
const HEARTBEAT_INTERVAL_MS = 10_000;
const lastBeat = new Map<string, number>();

export function beat(sessionId: string, force = false): void {
  const now = Date.now();
  if (!force && now - (lastBeat.get(sessionId) ?? 0) < HEARTBEAT_INTERVAL_MS) return;
  lastBeat.set(sessionId, now);
  db.update(researchSessions)
    .set({ heartbeatAt: new Date() })
    .where(eq(researchSessions.id, sessionId))
    .catch((err) => console.error('[deepdive] heartbeat failed:', err));
}

async function updateSessionStatus(sessionId: string, status: SessionStatus): Promise<void> {
  const update: Record<string, unknown> = { status };
  if (status === 'complete' || status === 'failed') {
    update.completedAt = new Date();
  }
  await db.update(researchSessions).set(update).where(eq(researchSessions.id, sessionId));
}

/**
 * Terminal bookkeeping shared by every tier: stamp the wall-clock duration,
 * mark the session complete and tell the stream.
 *
 * `durationMs` is stored rather than recomputed from `completedAt - createdAt`,
 * because a session can sit in `draft` for minutes before a worker picks it up
 * and a resumed session's createdAt is older still. The tier picker quotes
 * measured p50s off this column, so it has to mean "time actually spent
 * researching".
 *
 * `priorMs` carries what earlier legs of a paused-and-resumed run already
 * spent. Without it a run paused after fifty minutes and resumed for one would
 * report a one-minute investigation, and the p50s would drift towards fiction.
 */
async function finish(sessionId: string, startTime: number, priorMs = 0): Promise<void> {
  const durationMs = priorMs + (Date.now() - startTime);
  await db
    .update(researchSessions)
    .set({ status: 'complete', completedAt: new Date(), durationMs, resumeFrom: null })
    .where(eq(researchSessions.id, sessionId));
  emitStatus(sessionId, 'complete');
  emit(sessionId, { type: 'complete', data: { durationMs } });
  emitLog(sessionId, 'ℹ️', `Research complete in ${Math.round(durationMs / 1000)}s.`);
}

/** A run that could not finish: stopped on request, or failed with its reason. */
async function fail(sessionId: string, err: any): Promise<void> {
  const stopped = err?.name === 'AbortError' && shouldStop(sessionId);
  if (!stopped) console.error(`[deepdive] Research failed for session ${sessionId}:`, err);
  const errorMessage = stopped ? 'Stopped before it finished.' : (err?.message ?? 'Unknown error');
  emit(sessionId, { type: 'error', message: errorMessage });
  await db
    .update(researchSessions)
    .set({ status: stopped ? 'cancelled' : 'failed', completedAt: new Date(), errorMessage })
    .where(eq(researchSessions.id, sessionId))
    .catch(console.error);
}

export async function startResearch(sessionId: string): Promise<void> {
  // Don't await — run in background
  runResearch(sessionId).catch((err) => fail(sessionId, err));
}

/**
 * Run a session to completion in-process and return the final row.
 *
 * The workflow node used to start a session and then poll `research_status`
 * every five seconds for up to fifteen minutes. For the budgeted tiers that is
 * both slower than the work itself and a source of phantom timeouts, so they
 * get a direct await instead.
 */
export async function runResearchSync(sessionId: string): Promise<ResearchSession> {
  try {
    await runResearch(sessionId);
  } catch (err) {
    await fail(sessionId, err);
  }
  const [row] = await db.select().from(researchSessions).where(eq(researchSessions.id, sessionId)).limit(1);
  if (!row) throw new Error('Research session missing after run');
  return row;
}

/**
 * Everything a run spends — LLM tokens, cash, Tavily credits — is metered
 * against this session id for as long as the run is inside this call. The
 * meter is ambient rather than threaded through the tiers because `search()`
 * is shared with code that has no session.
 */
function runResearch(sessionId: string): Promise<void> {
  return runWithResearchMeter(sessionId, () => runTier(sessionId));
}

/** How often a running worker looks for a stop asked for by another process. */
const STOP_POLL_MS = 2_000;

async function stopAsked(sessionId: string): Promise<void> {
  const [row] = await db
    .select({ at: researchSessions.stopRequestedAt })
    .from(researchSessions)
    .where(eq(researchSessions.id, sessionId))
    .limit(1);
  if (row?.at) requestStop(sessionId);
}

async function runTier(sessionId: string): Promise<void> {
  getEmitter(sessionId);
  // A stop asked of an earlier go at this run must not halt this one.
  stopSignals.delete(sessionId);
  const ac = new AbortController();
  abortControllers.set(sessionId, ac);
  const startTime = Date.now();
  let watch: ReturnType<typeof setInterval> | undefined;

  try {
    // Load session
    const [session] = await db
      .select()
      .from(researchSessions)
      .where(eq(researchSessions.id, sessionId));

    if (!session) throw new Error('Session not found');
    // The step queue owns these; nothing here may touch them.
    if (session.engine === 'steps') return;

    const preset = depthPreset(coerceDepth(session.depth));
    if (preset.runner === 'phases') throw new Error(OLD_ENGINE_GONE);
    if (session.stopRequestedAt) {
      requestStop(sessionId);
      throwIfStopped(sessionId);
    }

    /**
     * The tier's config, with whatever the row actually stores laid over it:
     * `depth` is the authority, so an insert that omitted config cannot leave
     * the run reading defaults that were never written.
     */
    session.config = { ...preset.config, ...((session.config ?? {}) as Record<string, unknown>) };

    beat(sessionId, true);
    watch = setInterval(() => {
      beat(sessionId);
      stopAsked(sessionId).catch(() => {});
    }, STOP_POLL_MS);

    const priorMs = session.durationMs ?? 0;
    // The stored budget wins over the preset's (a caller may have narrowed it),
    // then the legacy timeLimitMinutes, then the preset default.
    const budgetMs =
      session.budgetMs ??
      (session.timeLimitMinutes ? session.timeLimitMinutes * 60_000 : null) ??
      preset.budgetMs;
    const budget = budgetMs ? createBudget(budgetMs, preset.reserves) : NO_BUDGET;

    const run =
      preset.runner === 'instant' ? runInstant : preset.runner === 'scan' ? runScan : runBrief;
    await updateSessionStatus(sessionId, 'phase1');
    emitStatus(sessionId, 'phase1');
    // Tagged with the tier's workload role so the spend lands on the row that
    // carries the switch for it. Without this every research call arrives as
    // `source:research` — one bucket for four tiers on two different models.
    await withActivity(preset.modelRole, () => run(sessionId, session, budget));
    await finish(sessionId, startTime, priorMs);
  } finally {
    if (watch) clearInterval(watch);
    // Ownership ends the moment the run does: `isRunning` reads this map.
    abortControllers.delete(sessionId);
    // The rest lingers: a browser still has the stream open and should receive
    // the closing frames. The stop flag outlives the throw that reports it.
    setTimeout(() => {
      activeEmitters.delete(sessionId);
      stopSignals.delete(sessionId);
    }, 30000);
  }
}
