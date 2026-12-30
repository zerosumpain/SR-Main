/**
 * Starting, steering and feeding runs.
 *
 * Every function here only writes intent to the database, so the web process may
 * call it: the step queue does the work ($lib/research/README.md). Who may call
 * is decided by the route or tool; nothing here reads a session.
 */
import { json } from '@sveltejs/kit';
import { and, eq, inArray, isNotNull, isNull, lte } from 'drizzle-orm';
import { db, type DbExecutor } from '$lib/db';
import { researchLeads, researchSessions, researchSteps, workflowFiles, type ResearchSession } from '$lib/db/schema';
import { coerceScope } from '$lib/deepdive/scope';
import { resumeSession } from '$lib/deepdive/resume';
import { isRunning, requestStop } from '$lib/deepdive/worker';
import { addSource } from './page-store.server';
import { enqueue } from './queue.server';
import { askedSince, carryOver, inHand, skipRounds } from './steps/run.server';
import { RESEARCH_KINDS, type ResearchKind, type ResearchLimits, type ResearchMode } from './types';

export interface StartRun {
  topic: string;
  goals?: string[];
  kind?: string;
  mode?: string;
  scope?: unknown;
  /** Pages to read first. */
  links?: string[];
  /** The owner's Drive files to read first. */
  driveFileIds?: string[];
  limits?: Partial<Record<keyof ResearchLimits, unknown>>;
  cadenceHours?: number;
  endsAt?: Date | string;
  parentSessionId?: string;
  seedContext?: unknown;
  conversationId?: string;
  principalId?: string;
}

/** A refusal in words the caller can show, with the HTTP status that fits it. */
export class RunError extends Error {
  constructor(message: string, readonly status = 400) {
    super(message);
    this.name = 'RunError';
  }
}

/** For a route: a refusal becomes its status and words; anything else is a fault. */
export function refused(err: unknown): Response {
  if (err instanceof RunError) return json({ error: err.message }, { status: err.status });
  throw err;
}

const MAX_LINKS = 20;
const HOUR = 60 * 60_000;
const DAY = 24 * HOUR;

/** The most anyone can ask for, whatever is typed. */
const CEILINGS: Record<keyof ResearchLimits, [min: number, max: number]> = {
  paidPerRun: [0, 200],
  paidPerDay: [0, 20],
  modelCallsPerRun: [10, 5000],
  modelCallsPerDay: [10, 500],
  maxDocuments: [1, 600],
  maxRounds: [1, 365],
};

const whole = (value: unknown, min: number, max: number): number | null =>
  typeof value === 'number' && Number.isFinite(value) ? Math.min(max, Math.max(min, Math.round(value))) : null;

/** Only what was asked for, clamped: the rest follows the mode's defaults. */
export function clampLimits(raw: unknown): Partial<ResearchLimits> {
  const out: Partial<ResearchLimits> = {};
  if (!raw || typeof raw !== 'object') return out;
  for (const [key, [min, max]] of Object.entries(CEILINGS) as Array<[keyof ResearchLimits, [number, number]]>) {
    const n = whole((raw as Record<string, unknown>)[key], min, max);
    if (n !== null) out[key] = n;
  }
  return out;
}

export const clampCadence = (hours: unknown): number => whole(hours, 1, 720) ?? 24;

/** Between an hour and a year from now; a month when nothing usable is given. */
export function clampEndsAt(value: unknown, now = Date.now()): Date {
  const t = value instanceof Date ? value.getTime() : typeof value === 'string' ? Date.parse(value) : NaN;
  return new Date(Number.isFinite(t) ? Math.min(now + 365 * DAY, Math.max(now + HOUR, t)) : now + 30 * DAY);
}

/** Web addresses only, each once. */
export const cleanLinks = (links: unknown): string[] => coerceScope({ seedUrls: links }).seedUrls.slice(0, MAX_LINKS);

const strings = (value: unknown): string[] =>
  Array.isArray(value) ? value.filter((v): v is string => typeof v === 'string' && !!v.trim()).map((v) => v.trim()) : [];

async function ownerFiles(ids: string[]) {
  if (!ids.length) return [];
  const rows = await db
    .select({ id: workflowFiles.id, name: workflowFiles.name })
    .from(workflowFiles)
    .where(and(inArray(workflowFiles.id, ids), eq(workflowFiles.principalId, 'owner')));
  if (rows.length !== ids.length) throw new RunError('One of those Drive files could not be found.', 404);
  return rows;
}

const planStep = (sessionId: string, round: number) => ({ sessionId, kind: 'plan' as const, key: `plan:${round}`, round });

/** Link pages and files to a run. Returns the sources that are new to it. */
async function attach(sessionId: string, candidates: Array<{ url: string; title: string; kind?: 'file' }>, exec: DbExecutor = db): Promise<string[]> {
  const fresh: string[] = [];
  for (const candidate of candidates) {
    const source = await addSource({ sessionId, candidate, addedBy: 'added' }, exec);
    if (source.isNew) fresh.push(source.sourceId);
  }
  return fresh;
}

const readSteps = (sessionId: string, round: number, sourceIds: string[]) =>
  sourceIds.map((sourceId) => ({ sessionId, kind: 'read' as const, key: `read:${sourceId}`, round, payload: { sourceId } }));

const driveCandidate = (f: { id: string; name: string }) => ({ url: `drive:${f.id}`, title: f.name.split('/').pop() ?? f.name, kind: 'file' as const });
const linkCandidate = (url: string) => ({ url, title: '' });

export async function startRun(o: StartRun): Promise<ResearchSession> {
  const topic = o.topic?.trim().slice(0, 600);
  if (!topic) throw new RunError('A question is needed.');
  const principalId = o.principalId ?? 'owner';
  const mode: ResearchMode = o.mode === 'standing' ? 'standing' : 'once';
  const kind: ResearchKind = (RESEARCH_KINDS as readonly string[]).includes(o.kind ?? '') ? (o.kind as ResearchKind) : 'knowledge';
  const links = cleanLinks(o.links ?? []);
  const fileIds = [...new Set(strings(o.driveFileIds))].slice(0, MAX_LINKS);
  if (fileIds.length && principalId !== 'owner') throw new RunError('Only the owner can add Drive files.', 403);
  const files = await ownerFiles(fileIds);
  const scope = coerceScope(o.scope);

  // Draft until its first step is queued, so a crash in between leaves nothing half-started running.
  const [run] = await db
    .insert(researchSessions)
    .values({
      topic,
      goals: strings(o.goals).slice(0, 10).map((g) => g.slice(0, 500)),
      engine: 'steps',
      depth: 'investigation',
      kind,
      mode,
      scope: links.length ? { ...scope, seedUrls: [...new Set([...scope.seedUrls, ...links])] } : scope,
      limits: clampLimits(o.limits),
      cadenceHours: mode === 'standing' ? clampCadence(o.cadenceHours) : null,
      endsAt: mode === 'standing' ? clampEndsAt(o.endsAt) : null,
      status: 'draft',
      round: 1,
      parentSessionId: o.parentSessionId ?? null,
      seedContext: (o.seedContext as object | undefined) ?? null,
      conversationId: o.conversationId ?? null,
      principalId,
    })
    .returning();

  const added = await attach(run.id, [...files.map(driveCandidate), ...cleanLinks([...links, ...scope.seedUrls]).map(linkCandidate)]);
  return db.transaction(async (tx) => {
    await enqueue([planStep(run.id, 1), ...readSteps(run.id, 1, added)], tx);
    const [row] = await tx.update(researchSessions).set({ status: 'working' }).where(eq(researchSessions.id, run.id)).returning();
    return row;
  });
}

async function load(id: string, exec: DbExecutor = db, lock = false): Promise<ResearchSession> {
  const query = exec.select().from(researchSessions).where(eq(researchSessions.id, id));
  const [run] = await (lock ? query.for('update') : query.limit(1));
  if (!run) throw new RunError('That research run no longer exists.', 404);
  return run;
}

/** The run's row is locked, so it cannot begin or finish its last answer meanwhile. */
async function notStopping(tx: DbExecutor, run: ResearchSession): Promise<void> {
  if (OVER.includes(run.status)) return;
  if (run.stopRequestedAt || (await closing(tx, run.id))) throw new RunError('It is stopping. Add this once it has finished.', 409);
}

function stepsOnly(run: ResearchSession): void {
  if (run.engine !== 'steps') throw new RunError('This run was made by the old engine and cannot be added to. Start a new run from it.', 409);
}

const OVER = ['complete', 'partial', 'failed', 'cancelled'];

/** Begin another round, inside the caller's transaction. The run's row is locked. */
export async function newRound(tx: DbExecutor, run: ResearchSession): Promise<number> {
  const round = run.round + 1;
  // What an earlier round left waiting would run first, and out of its place. Its pages come along; the rest is planned afresh.
  await skipRounds(run.id, tx);
  await carryOver(run.id, round, tx);
  await tx
    .update(researchSessions)
    .set({
      status: 'working',
      round,
      stopRequestedAt: null,
      pauseRequestedAt: null,
      nextRoundAt: null,
      completedAt: null,
      errorMessage: null,
      // A standing run whose time was up gets another stretch.
      ...(run.mode === 'standing' && run.endsAt && run.endsAt <= new Date() ? { endsAt: clampEndsAt(undefined) } : {}),
    })
    .where(eq(researchSessions.id, run.id));
  await enqueue([planStep(run.id, round)], tx);
  return round;
}

/** A finished or resting run starts again when it is given something; a paused one keeps it for later. */
async function wake(tx: DbExecutor, run: ResearchSession): Promise<{ round: number; started: boolean }> {
  if (run.status !== 'resting' && !OVER.includes(run.status)) return { round: run.round, started: false };
  return { round: await newRound(tx, run), started: true };
}

export interface Answer {
  ok: boolean;
  /** The run's status after the call. */
  status: string;
  /** What happened, in words. */
  message: string;
}

/** Whether the run is already on its one last answer, after a stop or its end date. */
async function closing(exec: DbExecutor, id: string): Promise<boolean> {
  const waiting = await exec
    .select({ payload: researchSteps.payload })
    .from(researchSteps)
    .where(and(eq(researchSteps.sessionId, id), isNotNull(researchSteps.ord), inArray(researchSteps.status, ['queued', 'running'])));
  return waiting.some((s) => !!(s.payload as { closing?: unknown }).closing);
}

const LAST_ANSWER = 'It is already writing its last answer.';

// Stop and pause are requests: no further step is taken once one is written, and
// the background process (steps/tend.server) does the rest. A stop gets one last
// answer from what was found, so it is not marked finished here.

export async function stopRun(id: string): Promise<Answer> {
  return db.transaction(async (tx) => {
    const run = await load(id, tx, true);
    stepsOnly(run);
    if (OVER.includes(run.status)) return { ok: false, status: run.status, message: 'This run has already finished.' };
    if (await closing(tx, id)) return { ok: true, status: run.status, message: LAST_ANSWER };
    await tx
      .update(researchSessions)
      .set({ stopRequestedAt: run.stopRequestedAt ?? new Date(), pauseRequestedAt: null })
      .where(eq(researchSessions.id, id));
    return { ok: true, status: 'stopping', message: 'Stopping. It will write one last answer from what it has found.' };
  });
}

export async function pauseRun(id: string): Promise<Answer> {
  return db.transaction(async (tx) => {
    const run = await load(id, tx, true);
    stepsOnly(run);
    if (run.status === 'paused') return { ok: true, status: 'paused', message: 'It is already paused.' };
    if (OVER.includes(run.status)) return { ok: false, status: run.status, message: 'This run has already finished.' };
    if (run.stopRequestedAt) return { ok: false, status: run.status, message: 'It is stopping.' };
    if (await closing(tx, id)) return { ok: false, status: run.status, message: LAST_ANSWER };
    const [busy] = await tx.select({ id: researchSteps.id }).from(researchSteps).where(inHand(id)).limit(1);
    await tx
      .update(researchSessions)
      .set({ pauseRequestedAt: new Date(), ...(busy ? {} : { status: 'paused' }) })
      .where(eq(researchSessions.id, id));
    return busy
      ? { ok: true, status: 'pausing', message: 'Pausing. What it is reading now will finish first.' }
      : { ok: true, status: 'paused', message: 'Paused.' };
  });
}

/** A round that has been settled is over: anything given to the run since needs a round of its own. */
async function settled(exec: DbExecutor, run: ResearchSession): Promise<boolean> {
  const [step] = await exec
    .select({ status: researchSteps.status })
    .from(researchSteps)
    .where(and(eq(researchSteps.sessionId, run.id), eq(researchSteps.key, `settle:${run.round}`)))
    .limit(1);
  return step?.status === 'done';
}

const unfinished = async (exec: DbExecutor, id: string): Promise<boolean> =>
  (await exec
    .select({ id: researchSteps.id })
    .from(researchSteps)
    .where(and(eq(researchSteps.sessionId, id), isNotNull(researchSteps.ord), inArray(researchSteps.status, ['queued', 'running'])))
    .limit(1)
  ).length > 0;

export async function resumeRun(id: string): Promise<Answer> {
  return db.transaction(async (tx) => {
    const run = await load(id, tx, true);
    stepsOnly(run);
    if (run.stopRequestedAt && !OVER.includes(run.status)) return { ok: false, status: run.status, message: 'It is stopping.' };
    const carryOn = () => tx.update(researchSessions).set({ status: 'working', pauseRequestedAt: null }).where(eq(researchSessions.id, id));
    if (run.status === 'working') {
      if (!run.pauseRequestedAt) return { ok: false, status: 'working', message: 'It is already going.' };
      await carryOn();
      return { ok: true, status: 'working', message: 'It will carry on.' };
    }
    if (run.status === 'complete') return { ok: false, status: 'complete', message: 'This run finished. Ask it a question to start another round.' };
    if (run.status === 'resting' && !run.pauseRequestedAt) return { ok: false, status: 'resting', message: 'It is resting until its next round.' };
    if (run.status === 'paused' || run.status === 'resting') {
      const waiting = await unfinished(tx, id);
      if ((await settled(tx, run)) && (waiting || (await askedSince(id, tx)))) {
        await newRound(tx, run);
        return { ok: true, status: 'working', message: 'Started another round with what you added.' };
      }
      if (waiting) {
        await carryOn();
        return { ok: true, status: 'working', message: 'Carrying on from where it was paused.' };
      }
      if (run.nextRoundAt && run.nextRoundAt > new Date()) {
        await tx.update(researchSessions).set({ status: 'resting', pauseRequestedAt: null }).where(eq(researchSessions.id, id));
        return { ok: true, status: 'resting', message: 'Carrying on. It looks again at its next round.' };
      }
    }
    await newRound(tx, run);
    return { ok: true, status: 'working', message: 'Started another round.' };
  });
}

/** Stop, pause or resume any run, old or new, and say truthfully what happened. */
export async function controlRun(id: string, action: 'stop' | 'pause' | 'resume'): Promise<Answer> {
  const run = await load(id);
  if (run.engine === 'steps') return action === 'stop' ? stopRun(id) : action === 'pause' ? pauseRun(id) : resumeRun(id);

  const over = OVER.includes(run.status);
  if (action === 'pause') {
    return { ok: false, status: run.status, message: over ? 'This run has already finished.' : 'A run this short cannot be paused. Stop it instead.' };
  }
  if (action === 'resume') {
    if (run.status === 'complete') return { ok: false, status: run.status, message: 'This run already finished.' };
    const outcome = await resumeSession(id);
    return outcome.ok
      ? { ok: true, status: 'working', message: 'Started again.' }
      : { ok: false, status: run.status, message: outcome.reason ?? 'It could not be started again.' };
  }
  if (over) return { ok: false, status: run.status, message: 'This run has already finished.' };

  // Written down for whichever process has it; told directly when that is this one.
  await db.update(researchSessions).set({ stopRequestedAt: new Date() }).where(eq(researchSessions.id, id));
  if (isRunning(id)) {
    requestStop(id);
    return { ok: true, status: 'stopping', message: 'Stopping.' };
  }
  const alive = run.heartbeatAt && Date.now() - run.heartbeatAt.getTime() < 90_000;
  if (alive) return { ok: true, status: 'stopping', message: 'Asked to stop. It will within a few seconds.' };
  await db
    .update(researchSessions)
    .set({ status: 'cancelled', completedAt: new Date(), errorMessage: 'Stopped before it finished.' })
    .where(eq(researchSessions.id, id));
  return { ok: true, status: 'cancelled', message: 'Stopped. Nothing was working on it.' };
}

/** Pages and Drive files to read. The caller has checked this is the owner. */
export async function addLinks(id: string, urls: string[], driveFileIds: string[] = []) {
  const run = await load(id);
  stepsOnly(run);
  const links = cleanLinks(urls);
  const files = await ownerFiles([...new Set(strings(driveFileIds))].slice(0, MAX_LINKS));
  if (files.length && run.principalId !== 'owner') throw new RunError('Drive files can only join the owner\u2019s research.', 403);
  if (!links.length && !files.length) throw new RunError('No web address or file to add.');
  const candidates = [...files.map(driveCandidate), ...links.map(linkCandidate)];
  // All under one lock on the run, or it could finish between the page being added and its reading being queued.
  return db.transaction(async (tx) => {
    const now = await load(id, tx, true);
    await notStopping(tx, now);
    // Attach first: a round is only started when there is something new for it.
    const fresh = await attach(id, candidates, tx);
    let started = false;
    if (fresh.length) {
      const woken = await wake(tx, now);
      started = woken.started;
      await enqueue(readSteps(id, woken.round, fresh), tx);
    }
    return { added: fresh.length, already: candidates.length - fresh.length, rejected: urls.length - links.length, started };
  });
}

/** A question for the next round, kept as a line of enquiry. */
export async function askNext(id: string, question: string): Promise<{ leadId: string; started: boolean }> {
  const query = question?.trim().slice(0, 500);
  if (!query) throw new RunError('A question is needed.');
  return db.transaction(async (tx) => {
    const run = await load(id, tx, true);
    stepsOnly(run);
    await notStopping(tx, run);
    const [lead] = await tx
      .insert(researchLeads)
      .values({ sessionId: id, query, origin: 'followup', originDetail: 'Asked by you', status: 'queued' })
      .returning({ id: researchLeads.id });
    const { started } = await wake(tx, run);
    return { leadId: lead.id, started };
  });
}

/** Rename, or change what a run may spend and how often it looks. */
export async function updateRun(
  id: string,
  o: { topic?: unknown; limits?: unknown; cadenceHours?: unknown; endsAt?: unknown },
): Promise<ResearchSession> {
  const run = await load(id);
  const set: Partial<typeof researchSessions.$inferInsert> = {};
  if (typeof o.topic === 'string' && o.topic.trim()) set.topic = o.topic.trim().slice(0, 600);
  if (o.limits !== undefined || o.cadenceHours !== undefined || o.endsAt !== undefined) {
    stepsOnly(run);
    if (o.limits !== undefined) set.limits = { ...((run.limits ?? {}) as object), ...clampLimits(o.limits) };
    if (o.cadenceHours !== undefined) set.cadenceHours = clampCadence(o.cadenceHours);
    if (o.endsAt !== undefined) set.endsAt = clampEndsAt(o.endsAt);
  }
  if (!Object.keys(set).length) throw new RunError('Nothing to change.');
  const [row] = await db.update(researchSessions).set(set).where(eq(researchSessions.id, id)).returning();
  return row;
}

/** Start the next round of every resting run whose time has come. Returns how many. */
export async function wakeRestingRuns(now = new Date()): Promise<number> {
  const due = await db
    .select({ id: researchSessions.id })
    .from(researchSessions)
    .where(
      and(
        eq(researchSessions.engine, 'steps'),
        eq(researchSessions.status, 'resting'),
        lte(researchSessions.nextRoundAt, now),
        isNull(researchSessions.stopRequestedAt),
        isNull(researchSessions.pauseRequestedAt),
      ),
    );
  let woken = 0;
  for (const { id } of due) {
    woken += await db.transaction(async (tx) => {
      const run = await load(id, tx, true);
      // Another caller may have been here first.
      if (run.status !== 'resting' || !run.nextRoundAt || run.nextRoundAt > now) return 0;
      // Its time is up: `tend` gives it a last answer and closes it.
      if (run.endsAt && run.endsAt <= now) return 0;
      await newRound(tx, run);
      return 1;
    });
  }
  return woken;
}
