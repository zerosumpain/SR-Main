// src/lib/home/presence/trip-log.ts
//
// Every journey anyone in the household has made, one row each, with what can be
// said about it: where from and to, how, how long, who was on it, how long they
// stayed and what they did there. And every day, in a line. PURE:
// `trip-log.server.ts` reads the trail, keeps the rows by month and never throws
// one away.
//
// The report (`patterns.ts`) says what usually happens. This is what did, so any
// figure on the page can be opened to the trips under it.

import { metresBetween } from './cluster';
import { localClock } from './forecast';
import { analysisFixes, bridgeSleeps, inDaylight, normaliseReadings, placeTitle, tripsFrom, type InsightFix } from './insights';
import { categoryOf, legsOf, onFootBetween, visitsFrom, type Category, type Leg, type PatternPlace, type Visit } from './patterns';
import type { How, Move, Timing } from './moves';

const MINUTE = 60_000;
const DAY = 86_400_000;
/** The same journey: same ends, and left and arrived within this of each other. */
const TOGETHER_MS = 12 * MINUTE;
/** …or this, when one of them had its time worked out. */
const TOGETHER_ROUGH_MS = 25 * MINUTE;
/** At the same place as someone for less than this is passing them. */
const MET_MS = 10 * MINUTE;
/** A stay that reaches this close to the last reading is still going on. */
const OPEN_MS = 20 * MINUTE;
/** Further out than its circle by this, a reading is outside home and not the drift of a phone on a table. */
const OUTSIDE_M = 60;
/** Steps a minute on foot, at an ordinary walk. */
export const STEPS_A_MINUTE = 100;

export interface Stop { name: string; category: Category; start: number; minutes: number }

export interface LoggedTrip {
  /** `<subject>-<minutes since 1970, base 36>`: the same journey has the same id each time it is read. */
  id: string;
  subject: string;
  from: string;
  to: string;
  /** As the places were called when it was kept; a place still active is read by its name today. */
  fromName: string;
  toName: string;
  category: Category;
  start: number;
  end: number;
  /** Local date, weekday (0 = Monday) and minute it left. */
  date: string;
  weekday: number;
  leftMin: number;
  minutes: number;
  km: number;
  how: How;
  timing: Timing;
  loop: boolean;
  reachKm: number;
  /** Known places passed through. */
  via: string[];
  stoppedMins: number;
  /** Minutes on foot or by bike on the way, and how many of the journey's were in daylight. */
  activeMins: number;
  daylightMins: number;
  /** Minutes there afterwards. Null: the trail does not say. */
  stay: number | null;
  /** Still there at the last reading. */
  open?: true;
  /** On foot while there. */
  stayActiveMins: number;
  /** Cafés and shops inside a big place. */
  stops: Stop[];
  /** Made the journey with them. */
  with: string[];
  /** Were there at the same time. */
  met: string[];
}

export interface LoggedDay {
  subject: string;
  date: string;
  /** Minutes the trail could see. */
  observed: number;
  /** On foot or by bike, away from home. A floor: PE, football and a walk with no phone are not in it. */
  active: number;
  daylight: number;
  walkKm: number;
  /** Sitting in something. */
  vehicle: number;
  vehicleKm: number;
  /** Minutes at places that are not home. */
  out: number;
  trips: number;
  /** Minute of the day first out and last home, when the trail shows them. */
  firstOut: number | null;
  lastHome: number | null;
  /** From the app, where there is any. */
  steps?: number;
  sleepHours?: number;
  restingHr?: number;
  workoutMins?: number;
  /** The app has been asked about this day, whatever it had to say. */
  asked?: true;
}

export interface TripLog { trips: LoggedTrip[]; days: LoggedDay[] }
export const EMPTY_LOG: TripLog = { trips: [], days: [] };

export interface HouseholdRead extends TripLog { visits: Visit[]; homeId: string | null }

export const tripId = (subject: string, start: number): string => `${subject}-${Math.round(start / MINUTE).toString(36)}`;
/** The id read back, or null for one that is not ours. */
export function readTripId(id: string): { subject: string; start: number } | null {
  const m = /^([a-z0-9_.]{1,60})-([a-z0-9]{4,8})$/i.exec(id);
  const start = m ? parseInt(m[2], 36) * MINUTE : NaN;
  return m && start > Date.UTC(2020, 0) && start < Date.UTC(2100, 0) ? { subject: m[1], start } : null;
}

const r0 = Math.round;
const r1 = (n: number) => Math.round(n * 10) / 10;
const parentOf = (placeId: string) => placeId.split('#')[0];

/** Active legs away from home, and what a walk with holes in it adds to them. */
function dayOf(days: Map<string, LoggedDay>, subject: string, at: number): LoggedDay {
  const date = localClock(at).date;
  let d = days.get(date);
  if (!d) days.set(date, (d = { subject, date, observed: 0, active: 0, daylight: 0, walkKm: 0, vehicle: 0, vehicleKm: 0, out: 0, trips: 0, firstOut: null, lastHome: null }));
  return d;
}

function daysFrom(subject: string, legs: Leg[], moves: Move[], visits: Visit[], home: PatternPlace | null): LoggedDay[] {
  const days = new Map<string, LoggedDay>();
  for (const l of legs) {
    const d = dayOf(days, subject, (l.start + l.end) / 2), mins = (l.end - l.start) / MINUTE;
    d.observed += mins;
    if (!l.active || (home && metresBetween(home.lat, home.lon, l.lat, l.lon) <= home.radiusM + OUTSIDE_M)) continue;
    d.active += mins;
    if (inDaylight((l.start + l.end) / 2, l.lat, l.lon)) d.daylight += mins;
  }
  for (const m of moves) {
    const d = dayOf(days, subject, m.start);
    d.trips += 1;
    if (m.from === home?.id && !m.loop) { const c = localClock(m.start).minute; d.firstOut = d.firstOut == null ? c : Math.min(d.firstOut, c); }
    if (m.to === home?.id && !m.loop) { const e = dayOf(days, subject, m.end), c = localClock(m.end).minute; e.lastHome = Math.max(e.lastHome ?? 0, c); }
    if (m.how === 'vehicle') { d.vehicle += m.minutes; d.vehicleKm += m.km; continue; }
    d.walkKm += m.how === 'walk' ? m.km : 0;
    // The phone slept for some of it: the rest of a walk was walked as well.
    const unseen = Math.max(0, m.minutes - m.stoppedMins - onFootBetween(legs, m.start, m.end));
    if (m.timing !== 'rough') d.active += unseen;
  }
  for (const v of visits) if (v.placeId !== home?.id) dayOf(days, subject, v.start).out += v.minutes;
  return [...days.values()].map((d) => ({
    ...d, observed: r0(d.observed), active: r0(d.active), daylight: r0(Math.min(d.daylight, d.active)), walkKm: r1(d.walkKm), vehicle: r0(d.vehicle), vehicleKm: r1(d.vehicleKm), out: r0(d.out),
  })).sort((a, b) => a.date.localeCompare(b.date));
}

/** Everyone's journeys, days and stays from their trail. Hands the loop back between people: it runs inside the site. */
export async function readHousehold(
  rows: InsightFix[], places: PatternPlace[], people: ReadonlyArray<{ subject: string }>, now: Date, homeId: string | null, breathe: () => Promise<void> = async () => {},
): Promise<HouseholdRead> {
  const home = places.find((p) => p.id === homeId) ?? null;
  const cats = new Map(places.map((p) => [p.id, categoryOf(p, homeId, home)]));
  const byId = new Map(places.map((p) => [p.id, p]));
  const all = normaliseReadings(rows);
  const each: Array<{ subject: string; moves: Move[]; legs: Leg[]; visits: Visit[]; lastSeen: number }> = [];
  for (const { subject } of people) {
    await breathe();
    const mine = all.filter((f) => f.subject === subject);
    if (!mine.length) continue;
    const { trips, moves } = tripsFrom(mine, places, now);
    const fixes = analysisFixes(bridgeSleeps(mine, places, now), now), legs = legsOf(fixes, now);
    each.push({ subject, moves, legs, visits: visitsFrom(fixes, trips, legs, places, cats, homeId, now), lastSeen: Math.max(...mine.map((f) => +f.ts)) });
  }
  const out: HouseholdRead = { trips: [], days: [], visits: each.flatMap((e) => e.visits), homeId };
  for (const { subject, moves, legs, visits, lastSeen } of each) {
    await breathe();
    out.days.push(...daysFrom(subject, legs, moves, visits, home));
    const journeys = moves.filter((m) => !m.loop);
    for (const m of moves) {
      const next = m.loop ? null : journeys.find((x) => x.start >= m.end - MINUTE && x !== m) ?? null;
      const there = m.loop ? [] : visits.filter((v) => parentOf(v.placeId) === m.to && v.end > m.end && v.start >= m.end - 15 * MINUTE && v.start < (next?.start ?? Infinity));
      const last = Math.max(0, ...there.map((v) => v.end));
      // Left from where they arrived: the stay is all of it, seen or slept through.
      const until = next && next.from === m.to ? next.start : last;
      const open = !next && last > 0 && lastSeen - last <= OPEN_MS && +now - last <= 90 * MINUTE;
      const together = each.filter((o) => o.subject !== subject && o.moves.some((x) => {
        const slack = m.timing === 'seen' && x.timing === 'seen' ? TOGETHER_MS : TOGETHER_ROUGH_MS;
        return x.from === m.from && x.to === m.to && x.loop === m.loop && Math.abs(x.start - m.start) <= slack && Math.abs(x.end - m.end) <= slack;
      })).map((o) => o.subject);
      const met = !until || m.to === homeId ? [] : each.filter((o) => o.subject !== subject && o.visits.some((v) => parentOf(v.placeId) === m.to && Math.min(v.end, until) - Math.max(v.start, m.end) >= MET_MS)).map((o) => o.subject);
      const c = localClock(m.start), onFoot = onFootBetween(legs, m.start, m.end);
      const active = m.how === 'vehicle' ? onFoot : Math.max(onFoot, m.timing === 'rough' ? 0 : m.minutes - m.stoppedMins);
      const mid = (m.start + m.end) / 2, at = m.path[Math.floor(m.path.length / 2)] ?? byId.get(m.to)!;
      out.trips.push({
        id: tripId(subject, m.start), subject, from: m.from, to: m.to, fromName: placeTitle(byId.get(m.from)), toName: placeTitle(byId.get(m.to)), category: cats.get(m.to) ?? 'unnamed',
        start: r0(m.start), end: r0(m.end), date: c.date, weekday: c.weekday, leftMin: c.minute, minutes: r1(m.minutes), km: r1(m.km), how: m.how, timing: m.timing, loop: m.loop, reachKm: r1(m.reachKm),
        via: m.via, stoppedMins: r0(m.stoppedMins), activeMins: r0(Math.max(0, active)), daylightMins: inDaylight(mid, at.lat, at.lon) ? r0(m.minutes) : 0,
        stay: until > m.end ? r0((until - m.end) / MINUTE) : null, ...(open ? { open: true as const } : {}), stayActiveMins: until > m.end ? r0(onFootBetween(legs, m.end, until)) : 0,
        stops: there.filter((v) => v.venue).map((v) => ({ name: v.venue!.label, category: v.category, start: r0(v.start), minutes: r0(v.minutes) })), with: together, met,
      });
    }
  }
  out.trips.sort((a, b) => a.start - b.start);
  return out;
}

/**
 * A new read laid over what is kept, a person's day at a time. A day is taken
 * from the new read only if the trail saw at least as much of it: a trail thinned
 * or lost since does not take the journeys with it.
 */
export function mergeLog(kept: TripLog, fresh: TripLog, from: string, to: string): TripLog {
  const key = (x: { subject: string; date: string }) => `${x.subject}|${x.date}`;
  const old = new Map(kept.days.map((d) => [key(d), d])), next = new Map(fresh.days.map((d) => [key(d), d]));
  const taken = new Set<string>();
  for (const [k, d] of next) if (d.date >= from && d.date <= to && d.observed >= (old.get(k)?.observed ?? 0) * 0.9) taken.add(k);
  const days = [...kept.days.filter((d) => !taken.has(key(d))), ...[...taken].map((k) => {
    const was = old.get(k), d = next.get(k)!;
    // What the app said about the day is not the trail's to lose.
    return { ...(was?.steps != null ? { steps: was.steps } : {}), ...(was?.sleepHours != null ? { sleepHours: was.sleepHours } : {}), ...(was?.restingHr != null ? { restingHr: was.restingHr } : {}), ...(was?.workoutMins != null ? { workoutMins: was.workoutMins } : {}), ...(was?.asked ? { asked: true as const } : {}), ...d };
  })];
  const trips = [...kept.trips.filter((t) => !taken.has(key(t))), ...fresh.trips.filter((t) => taken.has(key(t)))];
  return {
    trips: [...new Map(trips.map((t) => [t.id, t])).values()].sort((a, b) => a.start - b.start),
    days: days.sort((a, b) => a.date.localeCompare(b.date) || a.subject.localeCompare(b.subject)),
  };
}

/** Kept trips under the places' ids today: two he has since made one are one here, and a journey between the two is none. */
export function afterMerges(trips: readonly LoggedTrip[], into: ReadonlyMap<string, string>): LoggedTrip[] {
  if (!into.size) return [...trips];
  const now = (id: string) => { for (let i = 0; i < 10 && into.has(id); i++) id = into.get(id)!; return id; };
  return trips.map((t) => ({ ...t, from: now(t.from), to: now(t.to), via: [...new Set(t.via.map(now))] })).filter((t, i) => t.from !== t.to || trips[i].loop);
}

/** Journeys made together as one, in the order given: the five of them in one car is one journey to read. */
export function sharedTrips(trips: readonly LoggedTrip[]): LoggedTrip[][] {
  const out: LoggedTrip[][] = [];
  for (const t of trips) {
    const g = out.find((x) => x[0].from === t.from && x[0].to === t.to && x[0].loop === t.loop && Math.abs(x[0].end - t.end) <= TOGETHER_ROUGH_MS && x.every((o) => o.subject !== t.subject && (o.with.includes(t.subject) || t.with.includes(o.subject))));
    if (g) g.push(t);
    else out.push([t]);
  }
  return out;
}

// ── Finding them ────────────────────────────────────────────────────────────

export interface TripQuery {
  person: string | null;
  /** A place at either end. */
  place: string | null;
  category: Category | null;
  /** 0 = Monday. */
  weekday: number | null;
  how: How | null;
  with: string | null;
  from: string | null;
  to: string | null;
}

export function matching(trips: readonly LoggedTrip[], q: Partial<TripQuery>): LoggedTrip[] {
  return trips.filter((t) =>
    (!q.person || t.subject === q.person) && (!q.place || t.to === q.place || t.from === q.place) && (!q.category || t.category === q.category || t.stops.some((s) => s.category === q.category)) && (q.weekday == null || t.weekday === q.weekday)
    && (!q.how || t.how === q.how) && (!q.with || t.with.includes(q.with) || t.met.includes(q.with)) && (!q.from || t.date >= q.from) && (!q.to || t.date <= q.to));
}

/** The one with this id; or, because a time worked out twice can move, the same person's nearest within twenty minutes. */
export function findTrip(trips: readonly LoggedTrip[], id: string): LoggedTrip | null {
  const exact = trips.find((t) => t.id === id);
  if (exact) return exact;
  const read = readTripId(id);
  if (!read) return null;
  const near = trips.filter((t) => t.subject === read.subject && Math.abs(t.start - read.start) <= 20 * MINUTE).sort((a, b) => Math.abs(a.start - read.start) - Math.abs(b.start - read.start));
  return near[0] ?? null;
}

const median = (v: number[]) => { const s = [...v].sort((a, b) => a - b), n = s.length; return n ? (n % 2 ? s[(n - 1) / 2] : (s[n / 2 - 1] + s[n / 2]) / 2) : 0; };

export interface AgainstUsual {
  /** The person's other journeys between the same two places, the same way, newest first. */
  runs: LoggedTrip[];
  minutes: { median: number; low: number; high: number } | null;
  /** This one, less the usual. */
  slower: number | null;
  stay: { median: number; diff: number | null } | null;
  lastTime: LoggedTrip | null;
  /** Nobody had been before. */
  first: boolean;
}

export function againstUsual(trips: readonly LoggedTrip[], t: LoggedTrip): AgainstUsual {
  const group = (h: How) => (h === 'vehicle' ? 'vehicle' : 'active');
  const runs = trips.filter((x) => x.id !== t.id && x.subject === t.subject && x.from === t.from && x.to === t.to && x.loop === t.loop && group(x.how) === group(t.how)).sort((a, b) => b.start - a.start);
  // Neither a guess at the time nor a stop on the way says how long the journey takes.
  const clean = runs.filter((x) => x.timing !== 'rough' && x.stoppedMins < 10).map((x) => x.minutes).sort((a, b) => a - b);
  const stays = runs.map((x) => x.stay).filter((n): n is number => n != null);
  const minutes = clean.length >= 3 ? { median: r0(median(clean)), low: r0(clean[Math.floor(clean.length * 0.1)]), high: r0(clean[Math.ceil(clean.length * 0.9) - 1]) } : null;
  return {
    runs, minutes, slower: minutes && t.timing !== 'rough' ? r0(t.minutes - minutes.median) : null,
    stay: stays.length >= 3 ? { median: r0(median(stays)), diff: t.stay != null && !t.open ? r0(t.stay - median(stays)) : null } : null,
    lastTime: runs.find((x) => x.start < t.start) ?? null, first: !trips.some((x) => x.to === t.to && x.start < t.start),
  };
}

/** Steps a journey on foot is likely to have been, never more than the day had. */
export const stepsOn = (t: Pick<LoggedTrip, 'activeMins' | 'how'>, daySteps: number | null | undefined): number | null => {
  if (t.activeMins < 3) return null;
  const est = Math.round((t.activeMins * STEPS_A_MINUTE) / 50) * 50;
  return daySteps != null ? Math.min(est, daySteps) : est;
};
/** Whole days between two local dates. */
export const daysBetween = (a: string, b: string) => Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / DAY);
