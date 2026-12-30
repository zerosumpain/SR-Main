// src/lib/daydream/pace.server.ts
//
// The pace he set, and moving the heartbeat to it. The heartbeat's own rows are
// what the engine obeys; the setting is what the slider and the question's clock read.

import { and, desc, eq, gte, inArray, sql } from 'drizzle-orm';
import { activeNow } from '$lib/brain/ambitions.server';
import { db } from '$lib/db';
import { heartbeatActions, heartbeatPulses } from '$lib/db/schema';
import { getSetting, setSetting } from '$lib/server/models/settings';
import { WEEKLY_SECONDS, budgetStatus, windowStart } from './budget';
import { AMBITION_SLOWER, PACE_KEY, STOCK_PACE, pacesFor, readPace, tooSoon } from './pace';
import { localDayStart } from './types';
import { weekShareOf } from './usage.server';

/** The looks the slider drives. */
const PACED = ['daydream-mail', 'daydream-joined', 'daydream-think'];

export async function loadPace(): Promise<number> {
  return readPace((await getSetting<{ seconds?: unknown }>(PACE_KEY).catch(() => null))?.seconds) ?? STOCK_PACE;
}

/** How long one question lasts, in ms. */
export const questionMs = async (): Promise<number> => pacesFor(await loadPace()).question * 1_000;

type Woken = { id: string; cadenceSeconds: number };

/**
 * Whether this quick look (mail, what goes together) sits this wake out: an
 * ambition is on and it looked at the wake before. A look that only took mail
 * with a date close (`datedOnly`) does not count as its turn.
 */
export async function sitsOut(action: Woken, at: Date): Promise<boolean> {
  if (!(await activeNow()).length) return false;
  const [last] = await db
    .select({ ts: heartbeatPulses.ts })
    .from(heartbeatPulses)
    .where(and(eq(heartbeatPulses.actionId, action.id), inArray(heartbeatPulses.outcome, ['ok', 'error']), sql`coalesce(${heartbeatPulses.details}->>'datedOnly', '') <> 'true'`))
    .orderBy(desc(heartbeatPulses.ts))
    .limit(1);
  return !!last && tooSoon(last.ts, at, action.cadenceSeconds);
}

/** The wake at which a quick look will next really look. */
export async function nextLookAt(action: Woken & { nextRunAt: Date | null }): Promise<Date | null> {
  if (!action.nextRunAt || !(await sitsOut(action, action.nextRunAt))) return action.nextRunAt;
  return new Date(action.nextRunAt.getTime() + action.cadenceSeconds * 1_000 * (AMBITION_SLOWER - 1));
}

export async function setPace(seconds: number, now = new Date()): Promise<void> {
  const p = pacesFor(seconds);
  await db.transaction(async (tx) => {
    for (const [name, every] of [['daydream-mail', p.mail], ['daydream-joined', p.joined], ['daydream-think', p.wake]] as const) {
      // Counted from its last run, so going faster starts now and going slower
      // does not buy one more look first. One in the past runs on the next tick.
      await tx.update(heartbeatActions)
        .set({ cadenceSeconds: every, nextRunAt: sql`coalesce(${heartbeatActions.lastRunAt}, ${now.toISOString()}::timestamptz) + make_interval(secs => ${every})`, updatedAt: now })
        .where(eq(heartbeatActions.name, name));
    }
  });
  await setSetting(PACE_KEY, { seconds, at: now.toISOString() });
}

export interface Tracker {
  seconds: number;
  /** An ambition is on: mail and what goes together run half as often. */
  slowed?: boolean;
  /** Null when the model daydream runs on is not one of ChatGPT's: there is no allowance to show. */
  chatgpt: {
    /** The whole account's week, daydream's part of it, and when it starts again. Null when ChatGPT gave no answer. */
    week: { used: number; ours: number; resetAt: number | null } | null;
    today: { ours: number; cap: number };
    /** The short window, where the account has one. */
    window: { ours: number; cap: number; resetAt: number | null } | null;
    /** Why it has stopped, or null. */
    stopped: string | null;
    /** Percent of the week one look has cost, off this week's. Null until there have been enough to say. */
    perLook: number | null;
  } | null;
  /** The hours the first look keeps, and the question's. */
  hours: { mail: [string, string]; question: [string, string] };
  looksToday: number;
  lastLook: string | null;
  /** Notes thought through (`proposals/`): how many a day it may begin, how many it has, and what each has used of the week. */
  proposals: { perDay: number; today: number; each: number | null };
}

/** Enough looks for an average to mean something. */
const MIN_LOOKS = 5;

/** What the front page shows. It asks no model anything. */
export async function loadTracker(now = new Date()): Promise<Tracker> {
  const { resolveDaydreamModel } = await import('./model');
  const [seconds, model] = await Promise.all([loadPace(), resolveDaydreamModel()]);
  const status = await budgetStatus({ now, isCodexModel: model.provider === 'codex' });
  const meter = status.meter;
  const today = localDayStart(now);
  const weekFrom = windowStart(meter?.week?.resetAt ?? null, now, WEEKLY_SECONDS);
  const [row] = await db
    .select({
      today: sql<number>`count(*) FILTER (WHERE ${heartbeatPulses.ts} >= ${today.toISOString()}::timestamptz)::int`,
      week: sql<number>`count(*) FILTER (WHERE ${heartbeatPulses.ts} >= ${weekFrom.toISOString()}::timestamptz)::int`,
      last: sql<string | null>`max(${heartbeatPulses.ts})`,
    })
    .from(heartbeatPulses)
    .innerJoin(heartbeatActions, eq(heartbeatActions.id, heartbeatPulses.actionId))
    .where(and(inArray(heartbeatActions.name, PACED), eq(heartbeatPulses.outcome, 'ok'), gte(heartbeatPulses.ts, new Date(Math.min(today.getTime(), weekFrom.getTime())))));
  const kept = await db.select({ name: heartbeatActions.name, start: heartbeatActions.activeHoursStart, end: heartbeatActions.activeHoursEnd }).from(heartbeatActions).where(inArray(heartbeatActions.name, PACED));
  const hoursOf = (name: string): [string, string] => { const r = kept.find((k) => k.name === name); return [r?.start ?? '00:00', r?.end ?? '24:00']; };
  const looks = row?.week ?? 0;
  const { begunSince, loadPerDay } = await import('./proposals/proposals.server');
  const [perDay, begun] = await Promise.all([loadPerDay(), begunSince(weekFrom, now)]);
  return {
    seconds,
    slowed: (await activeNow()).length > 0,
    chatgpt: !status.applies ? null : {
      week: meter?.week ? { used: meter.week.usedPercent, ours: meter.week.ours, resetAt: meter.week.resetAt } : null,
      today: { ours: status.spentTodayWeeklyPct, cap: status.dailyCapPct },
      window: meter?.fiveHour ? { ours: status.spentThisWindowPct, cap: status.fiveHourCapPct, resetAt: meter.fiveHour.resetAt } : null,
      stopped: status.blockedReason,
      perLook: meter?.week && looks >= MIN_LOOKS ? meter.week.ours / looks : null,
    },
    hours: { mail: hoursOf('daydream-mail'), question: hoursOf('daydream-think') },
    looksToday: row?.today ?? 0,
    lastLook: row?.last ? new Date(row.last).toISOString() : null,
    proposals: { perDay, today: begun.today, each: meter?.week && begun.finished ? await weekShareOf('daydream-proposal', weekFrom, meter.week.usedPercent).then((all) => (all > 0 ? all / begun.finished : null)) : null },
  };
}
