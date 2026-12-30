// src/lib/brain/runs.server.ts
//
// A piece of work, from when it began (`jkai_run`): what the sequence and the
// factory are drawn from. A pass that does nothing leaves no row. A record of
// work must never stop the work, so every write here logs and carries on.
//
// A running row holds `alive_until`. Its worker moves that on while it works;
// one that has passed is read as stopped, decided when read, so nothing has to
// sweep after a process that died.

import { and, desc, eq, gte, inArray, isNull, or, sql } from 'drizzle-orm';
import { db } from '$lib/db';
import { daydreamThoughts, jkaiRun, jkaiThink } from '$lib/db/schema';
import type { StartedHook } from '$lib/context/activity';
import { plainMessage } from '$lib/daydream/plain-error';
import { cameOf, cameOfWatch, saysWhatCame, type Made, type PassResult } from './came';
import { JOBS, findProcess } from './processes';
import type { RunState, RunView, Station } from './types';

export type { Made };

export interface RunStart {
  /** A process id, or the name of one of its jobs (`processes.ts`). */
  process: string;
  title: string;
  ambitionId?: string;
  planId?: string;
  trigger?: 'clock' | 'event' | 'him' | 'jkai';
  steps?: number;
}

export interface RunEnd {
  state?: 'done' | 'failed' | 'stopped' | 'waiting';
  detail?: string;
  made?: Made[];
  error?: string;
}

export interface RunStep {
  detail?: string;
  stepNo?: number;
  steps?: number;
}

export const RUN_RETENTION_DAYS = 60;
export const LEASE_MS = 5 * 60_000;
const BEAT_MS = 60_000;
export const WORKER_GONE = 'It was cut off part way, most likely by a restart';

const said = (err: unknown) => (err instanceof Error ? err.message : String(err)).slice(0, 300);
const soft = async (what: string, write: () => Promise<unknown>): Promise<void> => {
  try {
    await write();
  } catch (err) {
    console.error(`[brain] ${what} not written:`, said(err));
  }
};
const leaseFrom = (now = Date.now()) => new Date(now + LEASE_MS);

function rowOf(o: RunStart) {
  const process = findProcess(o.process);
  return {
    id: crypto.randomUUID(),
    process: process?.id ?? o.process,
    station: process?.station ?? 'think',
    ambitionId: o.ambitionId ?? null,
    planId: o.planId ?? null,
    trigger: o.trigger ?? 'clock',
    title: o.title.slice(0, 120),
    steps: o.steps ?? null,
  };
}

export async function beginRun(o: RunStart): Promise<string> {
  const row = rowOf(o);
  await soft(`the start of "${row.title}"`, () => db.insert(jkaiRun).values({ ...row, aliveUntil: leaseFrom() }));
  return row.id;
}

/** Also keeps it alive. A run that had stopped to wait is running again. */
export async function stepRun(id: string, o: RunStep = {}): Promise<void> {
  await soft('a step', () =>
    db
      .update(jkaiRun)
      .set({
        state: 'running',
        aliveUntil: leaseFrom(),
        ...(o.detail !== undefined ? { detail: o.detail.slice(0, 300) } : {}),
        ...(o.stepNo !== undefined ? { stepNo: o.stepNo } : {}),
        ...(o.steps !== undefined ? { steps: o.steps } : {}),
      })
      .where(and(eq(jkaiRun.id, id), isNull(jkaiRun.endedAt))),
  );
}

export async function endRun(id: string, o: RunEnd = {}): Promise<void> {
  const state = o.state ?? 'done';
  await soft('the end of a run', () =>
    db
      .update(jkaiRun)
      .set({
        state,
        aliveUntil: null,
        endedAt: state === 'waiting' ? null : new Date(),
        ...(o.detail !== undefined ? { detail: o.detail.slice(0, 300) } : {}),
        ...(o.made !== undefined ? { made: o.made } : {}),
        ...(o.error !== undefined ? { error: o.error.slice(0, 500) } : {}),
      })
      .where(and(eq(jkaiRun.id, id), isNull(jkaiRun.endedAt))),
  );
}

/**
 * These threads are about to be deleted. Their long thinks (`jkai_think`, whose
 * ids their runs carry) go with them, and a run left waiting would say so for
 * ever. Call it before the delete. Core does the same for its own.
 */
export async function endThreadRuns(threadIds: string[]): Promise<void> {
  if (!threadIds.length) return;
  await soft('the end of a deleted thread', () =>
    db
      .update(jkaiRun)
      .set({ state: 'stopped', detail: 'Thread deleted', aliveUntil: null, endedAt: new Date() })
      .where(and(isNull(jkaiRun.endedAt), inArray(jkaiRun.id, db.select({ id: jkaiThink.id }).from(jkaiThink).where(inArray(jkaiThink.conversationId, threadIds))))),
  );
}

/** Moves the lease on while the work runs; call what it returns when it ends. A late beat never sets a waiting run going again. */
function keepAlive(id: string): () => void {
  const beat = () => soft('a beat', () => db.update(jkaiRun).set({ aliveUntil: leaseFrom() }).where(and(eq(jkaiRun.id, id), eq(jkaiRun.state, 'running'))));
  const every = setInterval(() => void beat(), BEAT_MS);
  every.unref?.();
  return () => clearInterval(every);
}

export async function withRun<T>(
  o: RunStart,
  work: (run: { id: string; step: (s: RunStep) => Promise<void> }) => Promise<T>,
  came: (t: T) => RunEnd,
): Promise<T> {
  const id = await beginRun(o);
  const stop = keepAlive(id);
  try {
    let out: T;
    try {
      out = await work({ id, step: (s) => stepRun(id, s) });
    } catch (err) {
      stop();
      await endRun(id, { state: 'failed', error: said(err) });
      throw err;
    }
    stop();
    let end: RunEnd = {};
    try {
      end = came(out);
    } catch (err) {
      console.error('[brain] what came of a run not worked out:', said(err));
    }
    await endRun(id, end);
    return out;
  } finally {
    stop();
  }
}

/** Each note's own page, found from the key it was kept under. One that cannot be found has no link. */
async function withPages(made: Made[]): Promise<Made[]> {
  const keys = made.filter((m) => m.kind === 'note' && !m.href && !/^\d+$/.test(m.id)).map((m) => m.id);
  if (!keys.length) return made;
  const rows = await db.select({ id: daydreamThoughts.id, key: daydreamThoughts.dedupeKey }).from(daydreamThoughts).where(inArray(daydreamThoughts.dedupeKey, keys)).catch(() => []);
  return made.map((m) => {
    const id = rows.find((r) => r.key === m.id)?.id;
    return id ? { ...m, id, href: `/jkai/thoughts/${encodeURIComponent(id)}` } : m;
  });
}

/**
 * One heartbeat pass. `started` is the handler saying it has begun
 * (`startedSomething`); `ended` writes what came of it, whether it said so or not.
 */
export function jobRun(job: { name: string; kind: string }, startedAt = Date.now()): { started: StartedHook; ended: (result: PassResult) => Promise<void> } {
  const watch = job.kind === 'targeted';
  const start: RunStart = watch ? { process: 'watches', title: 'Watching a task' } : { process: job.name, title: JOBS[job.name]?.title ?? job.name };
  let begun: Promise<string> | null = null;
  let over = false;
  let stop = () => {};

  return {
    started: async (o = {}) => {
      // Work left behind by a pass that has ended would beat for ever.
      if (over) return;
      begun ??= beginRun({ ...start, steps: o.steps }).then((id) => {
        stop = keepAlive(id);
        return id;
      });
      const id = await begun;
      if (o.detail) await stepRun(id, { detail: o.detail });
    },
    ended: async (result) => {
      over = true;
      try {
        const failed = result.outcome === 'error';
        const found = watch ? cameOfWatch(result) : cameOf(job.name, result);
        const came = found && { ...found, made: await withPages(found.made) };
        const end: RunEnd = failed
          ? { state: 'failed', detail: 'It did not finish', error: result.summary }
          : { state: 'done', detail: came?.detail ?? 'Nothing came of it', made: came?.made ?? [] };
        if (begun) {
          const id = await begun;
          stop();
          // It began, and then there was nothing to do: an empty pass leaves no row.
          if (!failed && !came && (result.outcome === 'skipped' || saysWhatCame(job.name))) {
            await soft('an empty pass', () => db.delete(jkaiRun).where(eq(jkaiRun.id, id)));
          } else await endRun(id, end);
        } else if (failed || came) {
          const row = rowOf(start);
          await soft(`"${row.title}"`, () =>
            db.insert(jkaiRun).values({
              ...row,
              state: end.state!,
              detail: end.detail,
              made: end.made ?? [],
              error: end.error?.slice(0, 500) ?? null,
              startedAt: new Date(startedAt),
              endedAt: new Date(),
            }),
          );
        }
      } catch (err) {
        console.error(`[brain] the run of ${job.name} not recorded:`, said(err));
      }
    },
  };
}

type RunRow = typeof jkaiRun.$inferSelect;

/** A running row whose lease has passed has lost its worker. PURE. */
export function workerGone(row: Pick<RunRow, 'state' | 'aliveUntil'>, now: Date): boolean {
  return row.state === 'running' && !!row.aliveUntil && row.aliveUntil.getTime() < now.getTime();
}

export function readRun(row: RunRow, now: Date): RunView {
  const gone = workerGone(row, now);
  const state = (gone ? 'stopped' : row.state) as RunState;
  const made = Array.isArray(row.made) ? (row.made as Made[]) : [];
  return {
    id: row.id,
    process: row.process,
    station: row.station as Station,
    ambitionId: row.ambitionId,
    planId: row.planId,
    state,
    title: row.title,
    detail: gone ? WORKER_GONE : row.detail,
    step: row.stepNo != null && row.steps != null ? [row.stepNo, row.steps] : null,
    startedAt: row.startedAt.toISOString(),
    endedAt: row.endedAt?.toISOString() ?? (gone ? row.aliveUntil!.toISOString() : null),
    nothing: state === 'done' && made.length === 0,
    ...(state === 'failed' && row.error ? { why: plainMessage(row.error) } : {}),
    href: row.href ?? made.find((m) => m.href)?.href ?? null,
  };
}

const MOST_RUNS = 500;

/** Everything since `since`, and whatever is running or waiting now, oldest first. */
export async function loadRuns(since: Date, now = new Date()): Promise<RunView[]> {
  const rows = await db
    .select()
    .from(jkaiRun)
    // A run whose worker went away long ago is not running, whatever its row says.
    .where(or(gte(jkaiRun.startedAt, since), eq(jkaiRun.state, 'waiting'), and(eq(jkaiRun.state, 'running'), gte(jkaiRun.aliveUntil, now))))
    .orderBy(desc(jkaiRun.startedAt))
    .limit(MOST_RUNS);
  return rows.reverse().map((r) => readRun(r, now));
}

/** Trimmed where pulses are trimmed. Bounded per call, and never throws. */
export async function pruneRuns(limit = 20_000): Promise<void> {
  await soft('the old runs trim', () =>
    db.execute(sql`
      DELETE FROM jkai_run
      WHERE id IN (
        SELECT id FROM jkai_run
        WHERE started_at < now() - (${RUN_RETENTION_DAYS} || ' days')::interval
        ORDER BY started_at
        LIMIT ${limit}
      )
    `),
  );
}
