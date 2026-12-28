// src/lib/home/presence/trip-log-forget.ts
//
// "Delete my data" reaches the trip log too. The log is read off the trail, so
// what the phone wrote is in both; a journey kept here after its readings were
// deleted would be the deletion not done.
//
// They come out of the months, out of everybody else's "with", and out of the
// week ahead, and are marked: the next build reads the whole trail again for what
// is left (another source's rows stay), and does not trust anything kept of theirs.
// A build already running when they asked cannot bring them back, for the same reason.

import { eq, like } from 'drizzle-orm';
import type { DbExecutor } from '$lib/db';
import { appSettings } from '$lib/db/schema';
import type { TripLog } from './trip-log';
import type { AheadDay, Lapsed } from './week-ahead';

export const MONTH_PREFIX = 'home.trips.';
export const AHEAD_KEY = 'home.ahead';
/** Subject → when they asked, epoch ms. Not under the months' prefix. */
export const FORGOTTEN_KEY = 'home.trips-forgotten';

/** The log with nothing of theirs in it. PURE. */
export function without(log: TripLog, subject: string): TripLog {
  const others = (list: string[]) => list.filter((s) => s !== subject);
  return {
    trips: log.trips.filter((t) => t.subject !== subject).map((t) => ({ ...t, with: others(t.with), met: others(t.met) })),
    days: log.days.filter((d) => d.subject !== subject),
  };
}

/** The week ahead with nothing of theirs in it: the hours the house is empty were partly theirs, so those go until the next build. PURE. */
export function aheadWithout<T extends { days: AheadDay[]; lapsed: Lapsed[] }>(ahead: T, subject: string): T {
  return {
    ...ahead, lapsed: ahead.lapsed.filter((x) => x.subject !== subject),
    days: ahead.days.map((d) => ({ ...d, expected: d.expected.filter((e) => e.subject !== subject).map((e) => ({ ...e, with: e.with.filter((s) => s !== subject) })), house: [], empty: [], full: [], out: Object.fromEntries(Object.entries(d.out).filter(([s]) => s !== subject)) })),
  };
}

export async function forgetTrips(subject: string, executor: DbExecutor, at = Date.now()): Promise<void> {
  const put = (key: string, value: unknown) => executor.insert(appSettings).values({ key, value }).onConflictDoUpdate({ target: appSettings.key, set: { value, updatedAt: new Date() } });
  const [mark] = await executor.select({ value: appSettings.value }).from(appSettings).where(eq(appSettings.key, FORGOTTEN_KEY));
  await put(FORGOTTEN_KEY, { ...((mark?.value as Record<string, number> | null) ?? {}), [subject]: at });
  for (const r of await executor.select({ key: appSettings.key, value: appSettings.value }).from(appSettings).where(like(appSettings.key, `${MONTH_PREFIX}%`))) {
    const log = r.value as TripLog | null;
    if (log?.trips && log.days) await put(r.key, without(log, subject));
  }
  const [ahead] = await executor.select({ value: appSettings.value }).from(appSettings).where(eq(appSettings.key, AHEAD_KEY));
  const kept = ahead?.value as { days: AheadDay[]; lapsed: Lapsed[] } | null;
  if (kept?.days) await put(AHEAD_KEY, aheadWithout(kept, subject));
}
