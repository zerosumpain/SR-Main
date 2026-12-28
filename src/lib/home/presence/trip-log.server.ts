// src/lib/home/presence/trip-log.server.ts
//
// Keeping the trip log (`trip-log.ts`), and reading it back. Built nightly from
// the same trail the patterns report reads, a month to a row in `app_settings`,
// and NEVER pruned: the household's movement history is kept for good. The last
// two days are read live over the top, so this morning's school run is there
// this morning. Beside it, once a night: the week ahead (`week-ahead.ts`) with
// how good it has been.
//
// A journey's path is not kept. It is in the trail, and is read for the one
// journey somebody opens. Everything here is the OWNER's: the caller checks, and
// `insightMembers` leaves out anyone not sharing now, whatever was kept before.

import { and, asc, eq, gte, inArray, isNotNull, like, lte } from 'drizzle-orm';
import { db } from '$lib/db';
import { appSettings, daydreamPlaces, daydreamTrail } from '$lib/db/schema';
import { getSetting, setSetting } from '$lib/server/models/settings';
import { idOf } from './checked';
import { loadHeld } from './checked.server';
import { metresBetween } from './cluster';
import { pilotDay, type DayPoint } from './companion-accounts';
import { dayBounds, heartRateAt } from './day-timeline';
import { holidayOn, localClock, offForHoliday, type SchoolCalendar } from './forecast';
import type { Plan } from './diary';
import { offsetOn } from './forecast-digest.server';
import { loadEffects, loadSchoolCalendar } from './forecast.server';
import { dailyHealth, type HealthDay } from './health-week';
import { insightMembers, trailRows } from './insights.server';
import { placeTitle, type InsightFix } from './insights';
import { categoryOf, type PatternPlace } from './patterns';
import { loadPlaceTypes } from './place-types.server';
import { getHomePlace } from './places';
import { trailGeneration } from './trail-generation';
import { MAX_USABLE_ACCURACY_M } from './types';
import { EMPTY_LOG, afterMerges, findTrip, mergeLog, readHousehold, readTripId, type HouseholdRead, type LoggedTrip, type TripLog } from './trip-log';
import { AHEAD_KEY, FORGOTTEN_KEY, MONTH_PREFIX, forgetTrips, without } from './trip-log-forget';
import { LEARN_DAYS, asHouse, diaryOn, lapsedHabits, learnFrom, scoreAhead, weekAhead, type AheadDay, type AheadScore, type Lapsed } from './week-ahead';

const DAY = 86_400_000;
/** The first build reaches back over everything there is. */
const FIRST_DAYS = 400;
const LIVE_DAYS = 3;
const LIVE_TTL_MS = 60_000;
/** Days of the app's health read the first time, and every night after. */
const HEALTH_FIRST = 31;
const HEALTH_AGAIN = 3;
/** As the report has it: further than this is a day away. */
const FAR_KM = 80;

const breathe = () => new Promise<void>((resolve) => setImmediate(resolve));
const monthOf = (date: string) => date.slice(0, 7);
const dateBack = (now: Date, days: number) => localClock(+now - days * DAY).date;

export interface StoredAhead {
  generatedAt: string;
  days: AheadDay[];
  /** One person at one kind of place; anybody from home; and out at all, by part of the day. */
  score: { person: AheadScore; house: AheadScore; out: AheadScore };
  lapsed: Lapsed[];
}

type Member = { subject: string; displayName: string; email?: string | null };

async function readMonths(months: readonly string[]): Promise<TripLog> {
  if (!months.length) return EMPTY_LOG;
  const rows = await db.select({ key: appSettings.key, value: appSettings.value }).from(appSettings).where(inArray(appSettings.key, months.map((m) => MONTH_PREFIX + m)));
  const logs = rows.map((r) => r.value as Partial<TripLog> | null);
  return { trips: logs.flatMap((l) => l?.trips ?? []).sort((a, b) => a.start - b.start), days: logs.flatMap((l) => l?.days ?? []).sort((a, b) => a.date.localeCompare(b.date)) };
}

const readForgotten = async (): Promise<Record<string, number>> => {
  const [row] = await db.select({ value: appSettings.value }).from(appSettings).where(eq(appSettings.key, FORGOTTEN_KEY)).limit(1);
  return (row?.value as Record<string, number> | null) ?? {};
};

async function writeMonths(log: TripLog, months: ReadonlySet<string>): Promise<void> {
  for (const m of months) await setSetting(MONTH_PREFIX + m, { trips: log.trips.filter((t) => monthOf(t.date) === m), days: log.days.filter((d) => monthOf(d.date) === m) } satisfies TripLog);
}

export async function monthsKept(): Promise<string[]> {
  const rows = await db.select({ key: appSettings.key }).from(appSettings).where(like(appSettings.key, `${MONTH_PREFIX}%`));
  return rows.map((r) => r.key.slice(MONTH_PREFIX.length)).filter((m) => /^\d{4}-\d{2}$/.test(m)).sort();
}

const monthsBetween = (from: string, to: string): string[] => {
  const out: string[] = [];
  for (let d = `${monthOf(from)}-15`; monthOf(d) <= monthOf(to); d = new Date(Date.parse(`${d}T12:00:00Z`) + 31 * DAY).toISOString().slice(0, 8) + '15') out.push(monthOf(d));
  return out;
};

/** Sleep, resting heart rate and workouts from the app, for the days it has not been asked about and the last few again. */
async function addHealth(log: TripLog, members: readonly Member[], now: Date): Promise<void> {
  const by = new Map(log.days.map((d) => [`${d.subject}|${d.date}`, d]));
  for (const m of members) {
    if (!m.email) continue;
    const asked = log.days.some((d) => d.subject === m.subject && d.asked), days: HealthDay[] = [];
    // One day more than wanted: a night begins the evening before.
    for (let i = (asked ? HEALTH_AGAIN : HEALTH_FIRST) + 1; i >= 1; i--) {
      const date = dateBack(now, i), tz = offsetOn(date), [from, to] = dayBounds(date, tz);
      const r = await pilotDay(m.email, { from, to, tz }).catch(() => null);
      if (r && !r.ok && r.reason === 'not-found') break;
      if (r?.ok) days.push({ date, from, to, timeline: r.value.timeline });
    }
    for (const [date, f] of [...dailyHealth(days)].slice(1)) {
      const d = by.get(`${m.subject}|${date}`);
      if (!d) continue;
      d.asked = true;
      if (f.steps != null) d.steps = Math.max(d.steps ?? 0, f.steps);
      if (f.sleepHours != null) d.sleepHours = f.sleepHours;
      if (f.restingHeartRate != null) d.restingHr = f.restingHeartRate;
      if (f.workoutMinutes) d.workoutMins = f.workoutMinutes;
    }
  }
}

function buildAhead(read: HouseholdRead, places: readonly PatternPlace[], cal: SchoolCalendar, plans: readonly Plan[], now: Date): StoredAhead {
  const home = places.find((p) => p.id === read.homeId), byId = new Map(places.map((p) => [p.id, p]));
  const far = (id: string) => { const p = byId.get(id); return !!home && !!p && metresBetween(home.lat, home.lon, p.lat, p.lon) / 1000 > FAR_KM; };
  const learned = learnFrom(read.visits, read.days, read.homeId, far), today = localClock(now).date;
  return {
    generatedAt: now.toISOString(), days: weekAhead(learned, read.visits, today, cal, plans, 8),
    score: { person: scoreAhead(learned, today, cal), house: scoreAhead(asHouse(learned), today, cal), out: scoreAhead({ ...learned, at: learned.parts }, today, cal) },
    lapsed: lapsedHabits(learned, today, cal),
  };
}

/**
 * The night's build, from the rows the report has just read. `steps`: each
 * person's daily count. `health`: ask the app about sleep and heart rate too.
 */
export async function buildTripLog(input: { rows: InsightFix[]; windowDays: number; places: PatternPlace[]; members: readonly Member[]; homeId: string | null; steps: ReadonlyMap<string, ReadonlyMap<string, number>>; now: Date; health: boolean }): Promise<{ trips: number; days: number }> {
  const { places, members, homeId, now } = input, forgotten = await readForgotten();
  // Somebody deleted their data: what is left of their trail is read again from the start.
  const first = !(await monthsKept()).length || Object.keys(forgotten).length > 0;
  const days = first ? FIRST_DAYS : input.windowDays;
  const rows = first ? await trailRows('trips:first', members.map((m) => m.subject), days, now) : input.rows;
  const read = await readHousehold(rows, places, members, now, homeId, breathe);
  // Nobody could be read (the app was not answering, so nobody counts as sharing): last night's stands.
  if (!read.days.length) return { trips: 0, days: 0 };
  // The window opens part way through its first day.
  const from = dateBack(now, days - 1), to = localClock(now).date, months = monthsBetween(read.days[0]?.date ?? to, to).filter((m) => m >= monthOf(from));
  const kept = Object.keys(forgotten).reduce(without, await readMonths(months));
  const log = mergeLog(kept, read, from, to);
  for (const d of log.days) { const n = input.steps.get(d.subject)?.get(d.date); if (n != null) d.steps = Math.max(d.steps ?? 0, n); }
  if (input.health) await addHealth(log, members, now);
  await writeMonths(log, new Set(months));
  await breathe();
  await setSetting(AHEAD_KEY, buildAhead(read, places, await loadSchoolCalendar(now), (await loadEffects(now)).plans, now));
  // Asked again since this began: the mark stays, and the next build does it again.
  const marks = await readForgotten(), left = Object.fromEntries(Object.entries(marks).filter(([s, at]) => forgotten[s] !== at));
  for (const s of Object.keys(left)) await forgetTrips(s, db, left[s]);
  if (Object.keys(marks).length) await setSetting(FORGOTTEN_KEY, left);
  return { trips: log.trips.length, days: log.days.length };
}

// ── Reading it back ─────────────────────────────────────────────────────────

export async function patternPlaces(): Promise<{ places: PatternPlace[]; homeId: string | null }> {
  const [rows, home, types] = await Promise.all([db.select().from(daydreamPlaces).where(eq(daydreamPlaces.status, 'active')), getHomePlace().catch(() => null), loadPlaceTypes().catch(() => ({}) as Awaited<ReturnType<typeof loadPlaceTypes>>)]);
  return {
    homeId: home?.id ?? null,
    places: rows.map((p) => { const t = types[p.id]; return { id: p.id, label: p.label, kind: p.kind, lat: p.lat, lon: p.lon, radiusM: p.radiusM, source: p.source, suggestedLabel: p.suggestedLabel, suggestedKind: p.suggestedKind, firstSeenAt: p.firstSeenAt, ...(t ? { lookup: { category: t.category, type: t.type, name: t.name } } : {}) }; }),
  };
}

/** The week ahead alone, read again: he changed what a day in it is. */
export async function rebuildAhead(now = new Date()): Promise<void> {
  const members = await insightMembers({ kind: 'owner' });
  const [rows, { places, homeId }] = await Promise.all([trailRows('patterns', members.map((m) => m.subject), LEARN_DAYS, now), patternPlaces()]);
  const read = await readHousehold(rows, places, members, now, homeId, breathe);
  if (read.days.length) await setSetting(AHEAD_KEY, buildAhead(read, places, await loadSchoolCalendar(now), (await loadEffects(now)).plans, now));
}

let live: { at: number; generation: number; key: string; value: Promise<TripLog> } | null = null;
/** The last two days as the trail has them now. */
async function liveLog(subjects: readonly string[], now: Date): Promise<TripLog> {
  const key = subjects.join(), generation = trailGeneration();
  if (live && live.key === key && live.generation === generation && +now - live.at < LIVE_TTL_MS && +now >= live.at) return live.value;
  const value = (async () => {
    const [rows, { places, homeId }] = await Promise.all([trailRows('trips:live', [...subjects], LIVE_DAYS, now), patternPlaces()]);
    const { trips, days } = await readHousehold(rows, places, subjects.map((subject) => ({ subject })), now, homeId, breathe);
    return { trips, days };
  })();
  live = { at: +now, generation, key, value };
  value.catch(() => { live = null; });
  return value;
}

export interface LogView extends TripLog {
  people: Array<{ subject: string; name: string; email: string | null; child: boolean }>;
  /** The live part could not be read: what is kept stands alone. */
  stale: boolean;
  /** Place id → its name and kind today. */
  places: Record<string, { name: string; category: string; lat: number; lon: number; radiusM: number }>;
  homeId: string | null;
}

/** Everything between two local dates, inclusive, for everyone sharing now, under the names places have today. */
export async function loadLog(from: string, to: string, now = new Date()): Promise<LogView> {
  const members = await insightMembers({ kind: 'owner' }), subjects = members.map((m) => m.subject), today = localClock(now).date;
  const liveFrom = dateBack(now, LIVE_DAYS - 2);
  const [kept, { places, homeId }, merged, fresh] = await Promise.all([
    readMonths(monthsBetween(from, to)), patternPlaces(),
    db.select({ id: daydreamPlaces.id, into: daydreamPlaces.mergedIntoId }).from(daydreamPlaces).where(isNotNull(daydreamPlaces.mergedIntoId)),
    to >= liveFrom && subjects.length ? liveLog(subjects, now).catch((err: unknown) => { console.error('[trips] live read failed:', err instanceof Error ? err.message : err); return null; }) : Promise.resolve(EMPTY_LOG),
  ]);
  const log = fresh ? mergeLog(kept, fresh, liveFrom, today) : kept;
  const home = places.find((p) => p.id === homeId) ?? null, byId = new Map(places.map((p) => [p.id, p])), may = new Set(subjects);
  const wards = new Set(members.flatMap((m) => m.guardianOf ?? []));
  const inside = (x: { subject: string; date: string }) => may.has(x.subject) && x.date >= from && x.date <= to;
  return {
    trips: afterMerges(log.trips.filter(inside), new Map(merged.map((m) => [m.id, m.into!]))).map((t) => {
      const a = byId.get(t.from), b = byId.get(t.to);
      return { ...t, with: t.with.filter((s) => may.has(s)), met: t.met.filter((s) => may.has(s)), ...(a ? { fromName: placeTitle(a) } : {}), ...(b ? { toName: placeTitle(b), category: categoryOf(b, homeId, home) } : {}) };
    }),
    days: log.days.filter(inside), stale: !fresh, homeId,
    people: members.map((m) => ({ subject: m.subject, name: m.displayName, email: m.email, child: wards.has(m.subject) })),
    places: Object.fromEntries(places.map((p) => [p.id, { name: placeTitle(p), category: categoryOf(p, homeId, home), lat: p.lat, lon: p.lon, radiusM: p.radiusM }])),
  };
}

/** The week ahead as the last night left it, from today on, under what the diary says now: an entry read this morning counts this morning. `all`: with what jkai holds back, which only the check wants. */
export async function loadAhead(now = new Date(), all = false): Promise<StoredAhead | null> {
  const { date: today, minute } = localClock(now);
  const [held, stored, cal, { plans }, members] = await Promise.all([all ? new Set<string>() : loadHeld(), getSetting<StoredAhead>(AHEAD_KEY).catch(() => null), loadSchoolCalendar(now), loadEffects(now), insightMembers({ kind: 'owner' })]);
  if (!stored?.days) return null;
  const may = new Set(members.map((m) => m.subject));
  const days = stored.days.filter((d) => d.date >= today).slice(0, 7).map((d) => {
    const diary = diaryOn(d.date, [...may], cal, plans);
    if (diary.away) return { ...d, ...diary, expected: [], house: [], out: {}, empty: [], full: [] };
    const here = (s: string) => may.has(s) && !diary.gone.some((g) => g.subject === s);
    // Today's shopping is not still to come at six in the evening.
    const ahead = <T extends { arriveTo: number }>(list: T[]) => (d.date === today ? list.filter((e) => e.arriveTo > minute) : list);
    const left = (list: typeof d.empty) => (d.date === today ? list.filter((w) => w.to > minute) : list);
    return {
      ...d, ...diary, off: holidayOn(cal, d.date)?.label ?? (holidayOn(cal, d.date) ? 'School is off' : null),
      house: ahead(d.house), empty: left(d.empty), full: diary.gone.length ? [] : left(d.full), out: Object.fromEntries(Object.entries(d.out).filter(([s]) => here(s))),
      expected: ahead(d.expected).filter((e) => here(e.subject) && !offForHoliday({ subject: e.subject, fromId: e.what, toId: e.what }, cal, d.date) && !held.has(idOf.ahead(e))),
    };
  });
  return { ...stored, days, lapsed: stored.lapsed.filter((x) => may.has(x.subject) && !held.has(idOf.lapsed(x))) };
}

export interface TripPath { points: DayPoint[] }
/** The readings of one journey, as the day map takes them. */
export async function tripPath(t: Pick<LoggedTrip, 'subject' | 'start' | 'end'>): Promise<DayPoint[]> {
  const rows = await db.select({ ts: daydreamTrail.ts, lat: daydreamTrail.lat, lon: daydreamTrail.lon, acc: daydreamTrail.accuracyM, mode: daydreamTrail.mode, kmh: daydreamTrail.speedKmh, age: daydreamTrail.readingAgeS }).from(daydreamTrail)
    .where(and(eq(daydreamTrail.subject, t.subject), gte(daydreamTrail.ts, new Date(t.start - 60_000)), lte(daydreamTrail.ts, new Date(t.end + 60_000)), isNotNull(daydreamTrail.lat), isNotNull(daydreamTrail.lon)))
    .orderBy(asc(daydreamTrail.ts)).limit(5000);
  return rows.filter((r) => (r.acc ?? 0) <= MAX_USABLE_ACCURACY_M && (r.age ?? 0) <= 300)
    .map((r) => [r.lon!, r.lat!, Math.round(+r.ts / 1000), r.acc ?? 0, r.mode && r.mode !== 'still' && r.mode !== 'unknown' ? 1 : 0, (r.kmh ?? 0) / 3.6]);
}

export interface TripHeart { average: number; highest: number; resting: number | null; bins: Array<[number, number]> }
/** What a watch said over the journey, and how the day and the night after went. Null: nothing to say, or no app. */
export async function tripHealth(email: string | null, t: Pick<LoggedTrip, 'start' | 'end' | 'date'>): Promise<{ heart: TripHeart | null; sleepAfter: number | null; steps: number | null } | null> {
  if (!email) return null;
  const read = async (date: string): Promise<HealthDay | null> => {
    const tz = offsetOn(date), [from, to] = dayBounds(date, tz), r = await pilotDay(email, { from, to, tz }).catch(() => null);
    return r?.ok ? { date, from, to, timeline: r.value.timeline } : null;
  };
  const next = localClock(Date.parse(`${t.date}T12:00:00Z`) + DAY).date;
  const [day, after] = await Promise.all([read(t.date), read(next)]);
  if (!day) return null;
  const figures = dailyHealth([day, ...(after ? [after] : [])]), bins: Array<[number, number]> = [];
  for (let s = Math.ceil(t.start / 60_000) * 60; s <= t.end / 1000; s += 60) { const v = heartRateAt(day.timeline.heartRate, s); if (v != null) bins.push([s, v]); }
  return {
    steps: figures.get(t.date)?.steps ?? null, sleepAfter: figures.get(next)?.sleepHours ?? null,
    heart: bins.length >= 3 ? { average: Math.round(bins.reduce((a, [, v]) => a + v, 0) / bins.length), highest: Math.max(...bins.map(([, v]) => v)), resting: day.timeline.restingHeartRate?.value ?? null, bins } : null,
  };
}

/** One trip, and everything kept round it to set it against. Null: no such trip, or not one the owner may see now. */
export async function loadTrip(id: string, now = new Date()): Promise<{ trip: LoggedTrip; view: LogView } | null> {
  const read = readTripId(id);
  if (!read) return null;
  const around = localClock(read.start).date, months = await monthsKept(), today = localClock(now).date;
  const from = months[0] ? `${months[0]}-01` : around;
  const view = await loadLog(from < around ? from : around, today, now), found = findTrip(view.trips, id);
  return found ? { trip: found, view } : null;
}
