// src/lib/home/presence/diary.server.ts
//
// The diary the forecast goes by (`diary.ts`): the family calendar's kept copy,
// which SR-Jkai-Core writes every six hours, and the trips in the planner, with
// jkai's reading of each. The readings are WRITTEN by `$lib/home-check` and only
// read here, so nothing on a page waits for a model. OWNER ONLY.

import { and, eq, gte, inArray } from 'drizzle-orm';
import { db } from '$lib/db';
import { daydreamCalendarExclusions, trip } from '$lib/db/schema';
import { getSetting, setSetting } from '$lib/server/models/settings';
import { freshSetting } from './checked.server';
import { TRIPS_CALENDAR, diaryItems, noiseTitles, readDiary, titleKey, type DiarySource, type ReadItem, type Reading, type Readings } from './diary';
import { localClock } from './forecast';
import { listMembers } from './members';
import { diaryEntries } from './school-breaks';

export const READINGS_KEY = 'home.diary.readings';
const FAMILY_CALENDAR_KEY = 'intel.family_calendar';
const DAY = 86_400_000;
/** Back as far as the forecast is scored over, and on as far as the calendar's copy goes. */
const BACK_DAYS = 60;
const ON_DAYS = 62;

export const loadReadings = async (): Promise<Readings> => (await getSetting<Readings>(READINGS_KEY).catch(() => null)) ?? {};
export const saveReadings = (r: Readings) => setSetting(READINGS_KEY, r);

/** Titles his calendar filter hides. The kept copy carries no series id, so a hidden series is matched by its name. */
async function hiddenTitles(): Promise<Set<string>> {
  const rows = await db.select({ title: daydreamCalendarExclusions.title, key: daydreamCalendarExclusions.titleKey, scope: daydreamCalendarExclusions.scope })
    .from(daydreamCalendarExclusions).where(eq(daydreamCalendarExclusions.hidden, true));
  // "Not this week" hides one date and says nothing of the rest.
  return new Set(rows.filter((r) => r.scope !== 'occurrence').map((r) => titleKey(r.key ?? r.title ?? '')).filter(Boolean));
}

/** Every entry near enough to matter, with the word that counts on it. */
export async function loadDiary(now = new Date()): Promise<ReadItem[]> {
  const today = localClock(now).date, from = localClock(+now - BACK_DAYS * DAY).date, to = localClock(+now + ON_DAYS * DAY).date;
  const [copy, trips, readings, hidden, members] = await Promise.all([
    getSetting(FAMILY_CALENDAR_KEY).catch(() => null),
    db.select({ title: trip.title, from: trip.startDate, to: trip.endDate }).from(trip).where(and(inArray(trip.status, ['planned', 'active']), gte(trip.endDate, today))).catch(() => []),
    loadReadings(), hiddenTitles().catch(() => new Set<string>()), listMembers(),
  ]);
  const planned = trips.map((t): DiarySource => ({ title: t.title, start: t.from, end: new Date(Date.parse(`${t.to}T12:00:00Z`) + DAY).toISOString().slice(0, 10), location: null, calendar: TRIPS_CALENDAR }));
  // The planner's own first: where both have it, it is the one with a trip behind it.
  return readDiary(diaryItems([...planned, ...diaryEntries(copy).map((e): DiarySource => ({ ...e, location: e.location ?? null, calendar: 'Family calendar' }))], from, to), readings, hidden, members.map((m) => m.subject));
}

export const loadNoise = async (now = new Date()): Promise<string[]> => noiseTitles(await loadDiary(now));

/** His word on an entry, which stands until he changes it. */
export async function ruleOnEntry(key: string, r: Pick<Reading, 'effect' | 'who'> & { memoryId?: string | null }, now = new Date()): Promise<void> {
  const readings = (await freshSetting<Readings>(READINGS_KEY)) ?? {};
  await saveReadings({ ...readings, [key]: { effect: r.effect, who: r.who, why: 'You said so.', because: null, sure: true, by: 'john', at: now.toISOString(), ...(r.memoryId ? { memoryId: r.memoryId } : {}) } });
}
