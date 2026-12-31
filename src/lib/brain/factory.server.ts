// src/lib/brain/factory.server.ts
//
// The six stations as they are now: what each process is doing, what it did
// today, and which are stuck and why. Indexed reads only, no model, and no
// private text: words come from the catalogue and from counts.

import { inArray, sql } from 'drizzle-orm';
import { db } from '$lib/db';
import { heartbeatActions } from '$lib/db/schema';
import { instantAtLocalTime, withinActiveHours, wallClock } from '$lib/constants/active-hours';
import { hiddenFault } from './came';
import { factoryHeadline } from './headline';
import { isHeld } from './hold.server';
import { JOBS, PLAN_WAITS, PLAN_WORK, PROCESSES, processOf, runsWhenHeld, type ProcessDef } from './processes';
import { WORKER_GONE, workerGone } from './runs.server';
import { STATIONS, type BrainView, type ProcessView, type Station } from './types';

export type Factory = NonNullable<BrainView['factory']>;

/** A heartbeat row with the last pulse that was not a skip. */
export interface JobRow {
  name: string;
  kind: string;
  status: string;
  cadenceSeconds: number;
  nextRunAt: Date | null;
  lastRunAt: Date | null;
  consecutiveFailures: number;
  activeHoursStart: string | null;
  activeHoursEnd: string | null;
  activeHoursTz: string | null;
  pulseOutcome: string | null;
  pulseDetails: unknown;
  pulseAt: Date | null;
}

export interface ProcessRuns {
  /** Today's, counted. */
  today: { runs: number; made: number; failed: number };
  latest: { title: string; detail: string | null; state: string; aliveUntil: Date | null; startedAt: Date } | null;
  open: Array<{ title: string; detail: string | null; state: string; aliveUntil: Date | null }>;
}

const OPS = '/admin/ops/live';
/** Shorter rhythms than this are not called late: a slow pass is not a stopped one. */
const LATE_FLOOR_MS = 10 * 60_000;
const FAILURES = 3;

/** London midnight, as an instant. */
export function startOfDay(now: Date): Date {
  const day = now.toLocaleDateString('sv-SE', { timeZone: 'Europe/London' });
  return instantAtLocalTime(day, '00:00', 'Europe/London') ?? new Date(`${day}T00:00:00Z`);
}

/** "at 11:15", with the day when it is not today. */
function at(when: Date, now: Date): string {
  const time = `at ${wallClock(when, 'Europe/London')}`;
  if (startOfDay(when).getTime() === startOfDay(now).getTime()) return time;
  const near = Math.abs(when.getTime() - now.getTime()) < 6 * 86_400_000;
  return `on ${when.toLocaleDateString('en-GB', { timeZone: 'Europe/London', ...(near ? { weekday: 'long' } : { day: 'numeric', month: 'long' }) })} ${time}`;
}
/** The heartbeat switches a job off at this many failures in a row (`HEARTBEAT_PAUSE_AFTER`; it imports this folder, so it is not taken from there). */
export const SWITCHED_OFF_AT = 10;
/** Fewer than that, and it was somebody who paused it: that is off, not broken. */
const pausedOnPurpose = (j: Pick<JobRow, 'status' | 'consecutiveFailures'>) => j.status !== 'active' && j.consecutiveFailures < SWITCHED_OFF_AT;
const jobTitle = (name: string) => JOBS[name]?.title ?? 'A watch on a task';

function stuckFor(jobs: JobRow[], runs: ProcessRuns | undefined, now: Date, held: boolean, working: boolean): ProcessView['stuck'] {
  const stuck = (why: string, since: Date | null, act: 'resume' | 'retry' | 'talk') => ({ why, since: since?.toISOString() ?? null, act, href: OPS });
  for (const j of jobs) {
    if (j.status !== 'active' && !pausedOnPurpose(j)) return stuck(`${jobTitle(j.name)} was switched off after failing.`, j.lastRunAt, 'resume');
  }
  const failing = jobs.find((j) => j.consecutiveFailures >= FAILURES);
  if (failing) return stuck(`${jobTitle(failing.name)} has failed ${failing.consecutiveFailures} times in a row.`, failing.pulseAt, 'retry');
  // Only the newest run counts: work done since shows it has moved on.
  const latest = runs?.latest;
  if (latest && workerGone(latest, now)) return stuck(`${WORKER_GONE}.`, latest.aliveUntil, 'retry');
  // A skip since is no sign that the fault has gone, so the last real pulse is what counts.
  const faulty = jobs.find((j) => j.pulseOutcome && j.pulseOutcome !== 'error' && hiddenFault(j.pulseDetails));
  if (faulty) return stuck(`${jobTitle(faulty.name)} reported a fault on its last run.`, faulty.pulseAt, 'retry');
  // A job that is running has not moved its next time on yet.
  if (working) return null;
  const late = jobs.find((j) => {
    if (!j.nextRunAt || (held && !runsWhenHeld(j.name)) || !withinActiveHours(j, now)) return false;
    return now.getTime() - j.nextRunAt.getTime() > Math.max(2 * j.cadenceSeconds * 1000, LATE_FLOOR_MS);
  });
  return late ? stuck(`${jobTitle(late.name)} is late: it was due ${at(late.nextRunAt!, now)}.`, late.nextRunAt, 'retry') : null;
}

function processView(p: ProcessDef, jobs: JobRow[], runs: ProcessRuns | undefined, now: Date, held: boolean): ProcessView {
  const running = runs?.open.find((r) => r.state === 'running' && !workerGone(r, now));
  const waiting = runs?.open.find((r) => r.state === 'waiting');
  const live = jobs.filter((j) => !pausedOnPurpose(j));
  const stuck = stuckFor(live, runs, now, held, !!running);
  const off = jobs.length > 0 && !live.length;
  const onHold = held && jobs.length > 0 && jobs.every((j) => !runsWhenHeld(j.name));
  const due = jobs
    .filter((j) => j.status === 'active' && JOBS[j.name]?.next && j.nextRunAt && !(held && !runsWhenHeld(j.name)))
    .sort((a, b) => a.nextRunAt!.getTime() - b.nextRunAt!.getTime())[0];
  const latest = runs?.latest;
  return {
    id: p.id,
    station: p.station,
    label: p.label,
    what: p.what,
    state: stuck ? 'stuck' : running ? 'working' : waiting ? 'waiting' : off ? 'off' : onHold ? 'waiting' : 'idle',
    now: running ? (running.detail ?? running.title) : onHold && !off ? 'On hold' : (waiting?.detail ?? null),
    last: latest && latest.state !== 'running' ? `${latest.title} ${at(latest.startedAt, now)}` : null,
    next: due ? `${JOBS[due.name].title} ${at(due.nextRunAt!, now)}` : null,
    today: runs?.today ?? { runs: 0, made: 0, failed: 0 },
    stuck,
  };
}

/** PURE. A process with no job on the heartbeat and no run is not shown. */
export function buildFactory(input: { jobs: JobRow[]; runs: Map<string, ProcessRuns>; held: boolean; now: Date }): Factory {
  const { jobs, runs, held, now } = input;
  const processes = PROCESSES.flatMap((p) => {
    // A watch on a task is switched off by being finished with, so only live ones count.
    const own = jobs.filter((j) => (j.kind === 'targeted' ? p.id === 'watches' && j.status === 'active' : processOf(j.name)?.id === p.id && j.status !== 'done'));
    const did = runs.get(p.id);
    return own.length || did ? [processView(p, own, did, now, held)] : [];
  });
  const counts = Object.fromEntries(STATIONS.map((s) => [s, 0])) as Record<Station, number>;
  const made = { ...counts };
  for (const p of processes) {
    counts[p.station] += p.today.runs;
    made[p.station] += p.today.made;
  }
  const outs = Object.fromEntries(STATIONS.map((s) => [s, made[s] ? `${made[s]} made` : 'Nothing yet'])) as Record<Station, string>;
  return {
    headline: factoryHeadline({ stuck: processes.filter((p) => p.state === 'stuck').length, held }),
    counts,
    outs,
    processes,
  };
}

const date = (v: unknown): Date | null => (v instanceof Date ? v : typeof v === 'string' ? new Date(v) : null);

async function loadJobs(): Promise<JobRow[]> {
  // One index step per row: pulses are far too many to read any other way.
  const res = await db.execute(sql`
    SELECT a.name, a.kind, a.status, a.cadence_seconds, a.next_run_at, a.last_run_at, a.consecutive_failures,
           a.active_hours_start, a.active_hours_end, a.active_hours_tz, p.outcome, p.details, p.ts
    FROM heartbeat_actions a
    LEFT JOIN LATERAL (
      SELECT outcome, details, ts FROM heartbeat_pulses
      WHERE action_id = a.id AND ts > now() - interval '3 days' AND outcome <> 'skipped'
      ORDER BY ts DESC LIMIT 1
    ) p ON true
    WHERE a.status <> 'done'
  `);
  return (res.rows as Array<Record<string, unknown>>).map((r) => ({
    name: r.name as string,
    kind: r.kind as string,
    status: r.status as string,
    cadenceSeconds: Number(r.cadence_seconds),
    nextRunAt: date(r.next_run_at),
    lastRunAt: date(r.last_run_at),
    consecutiveFailures: Number(r.consecutive_failures ?? 0),
    activeHoursStart: (r.active_hours_start as string | null) ?? null,
    activeHoursEnd: (r.active_hours_end as string | null) ?? null,
    activeHoursTz: (r.active_hours_tz as string | null) ?? null,
    pulseOutcome: (r.outcome as string | null) ?? null,
    pulseDetails: r.details,
    pulseAt: date(r.ts),
  }));
}

async function loadProcessRuns(now: Date): Promise<Map<string, ProcessRuns>> {
  const since = new Date(now.getTime() - 3 * 86_400_000);
  const [counted, latest, open] = await Promise.all([
    db.execute(sql`
      SELECT process, count(*)::int AS runs, count(*) FILTER (WHERE state = 'failed')::int AS failed,
             coalesce(sum(jsonb_array_length(made)), 0)::int AS made
      FROM jkai_run WHERE started_at >= ${startOfDay(now).toISOString()}::timestamptz GROUP BY process
    `),
    db.execute(sql`
      SELECT DISTINCT ON (process) process, plan_id, title, detail, state, alive_until, started_at
      FROM jkai_run WHERE started_at >= ${since.toISOString()}::timestamptz ORDER BY process, started_at DESC
    `),
    db.execute(sql`SELECT process, plan_id, title, detail, state, alive_until FROM jkai_run WHERE state IN ('running', 'waiting')`),
  ]);
  const out = new Map<string, ProcessRuns>();
  const of = (key: unknown) => {
    const id = String(key);
    let p = out.get(id);
    if (!p) out.set(id, (p = { today: { runs: 0, made: 0, failed: 0 }, latest: null, open: [] }));
    return p;
  };
  type Row = Record<string, unknown>;
  // A plan's run is called what the plan is called and says which step it is on: here it says neither.
  const named = (r: Row) => ({
    title: r.plan_id ? PLAN_WORK : String(r.title),
    detail: r.plan_id && r.detail !== PLAN_WAITS ? null : ((r.detail as string | null) ?? null),
  });
  for (const r of counted.rows as Row[]) of(r.process).today = { runs: Number(r.runs), made: Number(r.made), failed: Number(r.failed) };
  for (const r of latest.rows as Row[]) {
    of(r.process).latest = { ...named(r), state: String(r.state), aliveUntil: date(r.alive_until), startedAt: date(r.started_at)! };
  }
  for (const r of open.rows as Row[]) {
    of(r.process).open.push({ ...named(r), state: String(r.state), aliveUntil: date(r.alive_until) });
  }
  return out;
}

export async function loadFactory(now = new Date()): Promise<Factory> {
  const [jobs, runs, held] = await Promise.all([loadJobs(), loadProcessRuns(now), isHeld()]);
  return buildFactory({ jobs, runs, held, now });
}

// ── Setting a stuck one going ───────────────────────────────────────────────

/** The jobs of this part that a press is for: PURE. */
export function jobsToWake(id: string, op: 'retry' | 'resume', all: readonly JobRow[], now: Date): JobRow[] {
  const jobs = all.filter((j) => j.kind !== 'targeted' && processOf(j.name)?.id === id);
  if (op === 'resume') return jobs.filter((j) => j.status !== 'active' && !pausedOnPurpose(j));
  const on = jobs.filter((j) => j.status === 'active');
  const wrong = on.filter((j) => j.consecutiveFailures > 0 || (j.pulseOutcome !== 'error' && hiddenFault(j.pulseDetails)) || (j.nextRunAt && now.getTime() - j.nextRunAt.getTime() > LATE_FLOOR_MS));
  // One cut off by a restart has nothing against it: it is the one that ran last.
  return wrong.length ? wrong : on.sort((a, b) => (b.lastRunAt?.getTime() ?? 0) - (a.lastRunAt?.getTime() ?? 0)).slice(0, 1);
}

/** He pressed "Try again" or "Switch it back on". The worker takes it up at its next tick. */
export async function wakePart(id: string, op: 'retry' | 'resume', now = new Date()): Promise<{ ok: true; message: string } | { ok: false; reason: string }> {
  const [all, held] = await Promise.all([loadJobs(), isHeld()]);
  const jobs = jobsToWake(id, op, all, now);
  if (!jobs.length) return { ok: false, reason: 'There is nothing here to set going. Have another look.' };
  if (held && !jobs.some((j) => runsWhenHeld(j.name))) return { ok: false, reason: 'Everything is on hold. Press Carry on first.' };
  await db
    .update(heartbeatActions)
    .set({ nextRunAt: now, updatedAt: now, ...(op === 'resume' ? { status: 'active', consecutiveFailures: 0 } : {}) })
    .where(inArray(heartbeatActions.name, jobs.map((j) => j.name)));
  const later = jobs.every((j) => !withinActiveHours(j, now)) ? jobs[0].activeHoursStart : null;
  return { ok: true, message: later ? `It is asleep now, and tries again at ${later.slice(0, 5)}.` : 'It is trying again now.' };
}
