// src/lib/daydream/schedule.server.ts
//
// What the Schedule page shows, and moving a look. OWNER ONLY. The heartbeat's
// own rows are the schedule: nothing here keeps a copy that could disagree.

import { and, eq, gte, inArray, sql } from 'drizzle-orm';
import { db } from '$lib/db';
import { heartbeatActions, heartbeatPulses } from '$lib/db/schema';
import { localNow, type Fired, type Habit } from './habits/habits';
import { loadHabits } from './habits/habits.server';
import { reviewLine } from './news/news';
import { loadNewsState } from './news/news.server';
import { AMBITION_SLOWER } from './pace';
import { loadTracker, nextLookAt, questionMs, type Tracker } from './pace.server';
import { LOOKS, inHours, nextAfterEdit, partOfDay, type LookName } from './schedule';
import { localDayStart } from './types';

export interface LookRow {
  name: LookName;
  label: string;
  what: string;
  on: boolean;
  start: string | null;
  end: string | null;
  /** Seconds between looks. */
  every: number;
  paced: boolean;
  next: string | null;
  /** Today's looks as parts of the day, 0 to 1, no closer than five minutes. */
  runs: number[];
  looks: number;
  failed: number;
  /** What the last one came to, in words, and what it passed over. Only the news says. */
  last?: { line: string; passed: Array<{ title: string; why: string }> } | null;
}

export interface Schedule {
  looks: LookRow[];
  habits: Habit[];
  /** The last fortnight, newest first. */
  fired: Fired[];
  /** He has pressed for this one, and it has not looked yet. */
  asked: string | null;
  tracker: Tracker | null;
  nowPart: number;
  today: string;
}

const partOf = (at: Date): number => partOfDay(localNow(at).time);

export async function loadSchedule(now = new Date()): Promise<Schedule> {
  const names = LOOKS.map((l) => l.name as string);
  const bin = sql<string>`date_bin('5 minutes', ${heartbeatPulses.ts}, timestamptz '2000-01-01')`;
  const [rows, pulses, held, tracker, asks, news] = await Promise.all([
    db.select().from(heartbeatActions).where(inArray(heartbeatActions.name, names)),
    db.select({ name: heartbeatActions.name, at: bin, ok: sql<number>`count(*) FILTER (WHERE ${heartbeatPulses.outcome} = 'ok')::int`, failed: sql<number>`count(*) FILTER (WHERE ${heartbeatPulses.outcome} = 'error')::int` })
      .from(heartbeatPulses).innerJoin(heartbeatActions, eq(heartbeatActions.id, heartbeatPulses.actionId))
      .where(and(inArray(heartbeatActions.name, names), inArray(heartbeatPulses.outcome, ['ok', 'error']), gte(heartbeatPulses.ts, localDayStart(now)))).groupBy(heartbeatActions.name, bin).orderBy(bin),
    loadHabits(),
    loadTracker(now).catch((err: unknown) => { console.error('[daydream] tracker not read:', err instanceof Error ? err.message : err); return null; }),
    questionMs(),
    loadNewsState().then((n) => n.last).catch(() => null),
  ]);
  // With an ambition on, the two quick looks run half as often.
  const slowed = tracker?.slowed ? rows.filter((r) => r.name === 'daydream-mail' || r.name === 'daydream-joined') : [];
  const nexts = new Map(await Promise.all(slowed.map(async (r) => [r.name, await nextLookAt(r)] as const)));
  return {
    looks: LOOKS.flatMap((l): LookRow[] => {
      const r = rows.find((x) => x.name === l.name);
      if (!r) return [];
      const mine = pulses.filter((p) => p.name === l.name);
      return [{
        ...(l.name === 'daydream-news' && news ? { last: { line: reviewLine(news, now), passed: news.passed } } : {}),
        ...l, on: r.status === 'active', start: r.activeHoursStart, end: r.activeHoursEnd,
        // It wakes more often than it asks.
        every: l.name === 'daydream-think' ? asks / 1000 : r.cadenceSeconds * (nexts.has(r.name) ? AMBITION_SLOWER : 1),
        next: r.status === 'active' && (nexts.get(r.name) ?? r.nextRunAt) ? inHours(r, (nexts.get(r.name) ?? r.nextRunAt)!).toISOString() : null,
        runs: mine.map((p) => partOf(new Date(p.at))), looks: mine.reduce((n, p) => n + p.ok + p.failed, 0), failed: mine.reduce((n, p) => n + p.failed, 0),
      }];
    }),
    habits: held.habits,
    fired: held.fired.filter((f) => +now - Date.parse(f.at) < 14 * 86_400_000).reverse(),
    asked: held.asked, tracker, nowPart: partOf(now), today: localNow(now).day,
  };
}

/** Its switch and its hours. False when there is no such look. */
export async function setLook(name: LookName, to: { on: boolean; start: string; end: string }, now = new Date()): Promise<boolean> {
  const [row] = await db.select().from(heartbeatActions).where(eq(heartbeatActions.name, name)).limit(1);
  if (!row) return false;
  const next = { ...row, activeHoursStart: to.start, activeHoursEnd: to.end, activeHoursTz: row.activeHoursTz ?? 'Europe/London' };
  await db.update(heartbeatActions)
    .set({ status: to.on ? 'active' : 'paused', activeHoursStart: next.activeHoursStart, activeHoursEnd: next.activeHoursEnd, activeHoursTz: next.activeHoursTz, nextRunAt: nextAfterEdit(next, now), updatedAt: now })
    .where(eq(heartbeatActions.id, row.id));
  return true;
}
