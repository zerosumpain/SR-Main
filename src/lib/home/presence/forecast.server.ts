// src/lib/home/presence/forecast.server.ts
//
// The forecast for a viewer: the learned trail analysis (`insights.server`,
// scoped and consent-checked there) turned into routines, next moves, what
// looks off and the departure pattern (`forecast.ts`). The page, the watch
// notifier and the app's native lane all come through here, so every surface
// answers from one computation.

import { and, eq, gte, inArray } from 'drizzle-orm';
import { db } from '$lib/db';
import { daydreamPlaces, forecastFeedback } from '$lib/db/schema';
import { loadPresenceInsights } from './insights.server';
import { getHomePlace } from './places';
import { getSetting, setSetting } from '$lib/server/models/settings';
import { buildForecast, cleanHolidays, type FamilyForecast, type ForecastCorrection, type Holiday, type SchoolCalendar } from './forecast';
import { idOf } from './checked';
import { loadHeld } from './checked.server';
import { effectsOf, type DiaryEffects } from './diary';
import { loadDiary } from './diary.server';
import type { PresenceInsights } from './insights';
import type { PeopleViewer } from './viewer';

export interface ForecastRead {
  forecast: FamilyForecast;
  insights: PresenceInsights;
  homeIds: string[];
  homeId: string | null;
  cal: SchoolCalendar;
}

export async function homePlaceIds(): Promise<Set<string>> {
  const rows = await db.select({ id: daydreamPlaces.id }).from(daydreamPlaces)
    .where(eq(daydreamPlaces.kind, 'home'));
  return new Set(rows.map((r) => r.id));
}

/**
 * The "that's wrong" corrections of the window. A failed read is none: the
 * forecast stands without them, as it did before they existed.
 */
export async function forecastCorrections(days: number, now = new Date()): Promise<ForecastCorrection[]> {
  try {
    const rows = await db.select().from(forecastFeedback)
      .where(gte(forecastFeedback.createdAt, new Date(+now - days * 86_400_000)));
    return rows.map((r) => ({
      subject: r.subject,
      kind: r.kind === 'arriving' ? 'arriving' : 'routine',
      routineId: r.routineId,
      departedAt: r.departedAt,
      date: r.date,
    }));
  } catch (error) {
    console.warn('[forecast] corrections unavailable:', (error as Error).message);
    return [];
  }
}

export const HOLIDAYS_KEY = 'home.forecast.holidays';

export async function loadHolidays(): Promise<Holiday[]> {
  return cleanHolidays(await getSetting(HOLIDAYS_KEY).catch(() => null));
}

export async function saveHolidays(value: unknown): Promise<Holiday[]> {
  const holidays = cleanHolidays(value);
  await setSetting(HOLIDAYS_KEY, holidays);
  return holidays;
}

/** What the diary does to the forecast now. One that cannot be read does nothing. */
export const loadEffects = async (now = new Date()): Promise<DiaryEffects> =>
  loadDiary(now).then(effectsOf).catch((error: unknown) => { console.warn('[forecast] diary unavailable:', (error as Error).message); return { holidays: [], away: [], offWork: [], plans: [] }; });

/** The days that are not ordinary ones, typed in by the owner and out of the diary, and the schools and workplaces they touch. A failed read is no calendar. */
export async function loadSchoolCalendar(now = new Date()): Promise<SchoolCalendar> {
  try {
    const [typed, diary, schools] = await Promise.all([
      loadHolidays(), loadEffects(now),
      db.select({ id: daydreamPlaces.id, kind: daydreamPlaces.kind }).from(daydreamPlaces).where(and(inArray(daydreamPlaces.kind, ['school', 'work']), eq(daydreamPlaces.status, 'active'))),
    ]);
    const holidays = [...typed, ...diary.holidays].sort((a, b) => a.from.localeCompare(b.from)), of = (kind: string) => new Set(schools.filter((r) => r.kind === kind).map((r) => r.id));
    return { holidays, schoolIds: of('school'), away: diary.away, offWork: diary.offWork, workIds: of('work') };
  } catch (error) {
    console.warn('[forecast] school calendar unavailable:', (error as Error).message);
    return { holidays: [], schoolIds: new Set() };
  }
}

/** `all`: with the moves jkai holds back (`checked.ts`), which only the check wants. */
export async function loadForecast(viewer: PeopleViewer, days = 28, person: string | null = null, now = new Date(), all = false): Promise<ForecastRead> {
  const [held, insights, homes, home, corrections, cal] = await Promise.all([
    all ? new Set<string>() : loadHeld(),
    loadPresenceInsights(viewer, days, person, now), homePlaceIds(), getHomePlace().catch(() => null),
    forecastCorrections(days, now), loadSchoolCalendar(now),
  ]);
  const homeId = home?.id ?? null;
  const forecast = buildForecast(insights, homes, now, homeId, corrections, cal);
  if (held.size) forecast.next = forecast.next.filter((m) => !held.has(idOf.next(m)));
  return { forecast, insights, homeIds: [...homes], homeId, cal };
}
