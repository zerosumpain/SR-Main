// src/lib/home/presence/trip-compare.ts
//
// Journeys set against each other: a few side by side, minute by minute, and
// every run of one route split by who was on it, the day, when it left, how, or
// the month. PURE; the rows are `trip-log.ts`'s.
//
// Made together, the five of them in one car are ONE run here, or a family would
// count five times for every journey it makes. A difference is said only when it
// is bigger than chance would make it (`differ`, the same rule as the activity
// page): five runs a side and twice the standard error, more when many groups are compared.

import { metresBetween } from './cluster';
import { differ } from './activity';
import type { DayPoint } from './companion-accounts';
import { circularMedianMinute } from './stats';
import { sharedTrips, type LoggedTrip } from './trip-log';

export const COMPARE_MAX = 4;
export const SPLITS = [
  { id: 'who', label: 'Who was on it' }, { id: 'weekday', label: 'Day of the week' }, { id: 'leaving', label: 'When it left' }, { id: 'how', label: 'How' }, { id: 'month', label: 'Month' },
] as const;
export type Split = (typeof SPLITS)[number]['id'];
const DAYS = ['Mondays', 'Tuesdays', 'Wednesdays', 'Thursdays', 'Fridays', 'Saturdays', 'Sundays'];
const HOW = { walk: 'On foot', active: 'On foot or bike', vehicle: 'By car or train' } as const;
/** A walk against a drive says nothing about the road, so runs are read one way at a time unless asked. */
export type Way = 'foot' | 'vehicle' | 'any';
export const WAYS: ReadonlyArray<{ id: Way; label: string }> = [{ id: 'foot', label: 'On foot or bike' }, { id: 'vehicle', label: 'By car or train' }, { id: 'any', label: 'Any way' }];
export const wayOf = (t: Pick<LoggedTrip, 'how'>): Way => (t.how === 'vehicle' ? 'vehicle' : 'foot');
/** How it is mostly done. */
export const usualWay = (runs: readonly Run[]): Way => (runs.filter((r) => r.trip.how === 'vehicle').length * 2 > runs.length ? 'vehicle' : 'foot');

/** Fewer than this and a median says little: the page shows it faint. */
export const ENOUGH = 3;

/** One journey, whoever was on it. */
export interface Run { trip: LoggedTrip; who: string[]; /** Minutes less any stop on the way. */ moving: number; /** Over the moving time. Null when the times are too rough to say. */ kmh: number | null }

const timed = (t: LoggedTrip) => t.timing !== 'rough';

export function runOf(g: readonly LoggedTrip[]): Run {
  // The one whose times were seen speaks for the car.
  const order = { seen: 0, close: 1, rough: 2 } as const, trip = [...g].sort((a, b) => order[a.timing] - order[b.timing])[0];
  const moving = Math.max(1, trip.minutes - (trip.stoppedMins >= 5 ? trip.stoppedMins : 0));
  return { trip, who: [...new Set(g.flatMap((t) => [t.subject, ...t.with]))].sort(), moving, kmh: timed(trip) ? Math.round((trip.km / moving) * 600) / 10 : null };
}
export const runsOf = (trips: readonly LoggedTrip[]): Run[] => sharedTrips(trips).map(runOf);

export interface Spread { median: number; low: number; high: number }
export interface RunGroup { key: string; label: string; n: number; minutes: Spread | null; kmh: number | null; left: number; stay: number | null; stopped: number; runs: Run[] }

const median = (v: number[]) => { const s = [...v].sort((a, b) => a - b), n = s.length; return n % 2 ? s[(n - 1) / 2] : (s[n / 2 - 1] + s[n / 2]) / 2; };
const at = (s: number[], q: number) => s[Math.min(s.length - 1, Math.max(0, Math.round(q * (s.length - 1))))];
const spread = (v: number[]): Spread | null => { if (!v.length) return null; const s = [...v].sort((a, b) => a - b); return { median: Math.round(median(s)), low: Math.round(at(s, 0.1)), high: Math.round(at(s, 0.9)) }; };
const two = (n: number) => String(n).padStart(2, '0');

function keyOf(r: Run, by: Split, name: (s: string) => string): { key: string; label: string; order: number } {
  const t = r.trip;
  if (by === 'who') return { key: r.who.join('+'), label: r.who.length === 1 ? `${name(r.who[0])} alone` : r.who.map(name).join(', '), order: 0 };
  if (by === 'weekday') return { key: String(t.weekday), label: DAYS[t.weekday], order: t.weekday };
  if (by === 'how') return { key: t.how, label: HOW[t.how], order: 0 };
  if (by === 'month') { const m = t.date.slice(0, 7); return { key: m, label: new Date(`${m}-15T12:00:00Z`).toLocaleDateString('en-GB', { month: 'long', year: 'numeric', timeZone: 'UTC' }), order: Number(m.replace('-', '')) }; }
  const h = Math.floor(t.leftMin / 60) % 24;
  return { key: two(h), label: `${two(h)}:00 to ${two(h)}:59`, order: h };
}

/** Every run in its group. Days, hours and months in their own order; people and ways by how often. */
export function splitRuns(runs: readonly Run[], by: Split, name: (s: string) => string = (s) => s): RunGroup[] {
  const groups = new Map<string, { label: string; order: number; runs: Run[] }>();
  for (const r of runs) { const k = keyOf(r, by, name), g = groups.get(k.key); if (g) g.runs.push(r); else groups.set(k.key, { label: k.label, order: k.order, runs: [r] }); }
  return [...groups].map(([key, g]) => {
    const clean = g.runs.filter((r) => timed(r.trip)), speeds = clean.flatMap((r) => (r.kmh == null ? [] : [r.kmh])), stays = g.runs.flatMap((r) => (r.trip.stay == null || r.trip.open ? [] : [r.trip.stay]));
    return {
      key, label: g.label, order: g.order, n: g.runs.length, minutes: spread(clean.map((r) => r.moving)), kmh: speeds.length ? Math.round(median(speeds)) : null,
      left: Math.round(circularMedianMinute(g.runs.map((r) => r.trip.leftMin))), stay: stays.length ? Math.round(median(stays)) : null, stopped: g.runs.filter((r) => r.trip.stoppedMins >= 5).length, runs: g.runs,
    };
  }).sort((a, b) => a.order - b.order || b.n - a.n || a.label.localeCompare(b.label)).map(({ order: _, ...g }) => g);
}

export interface Difference { quick: string; slow: string; minutes: number; n: [number, number] }
/** The widest gap between two groups that is not chance. Null is the usual answer. */
export function differenceIn(groups: readonly RunGroup[]): Difference | null {
  let best: Difference | null = null;
  // The widest of ten gaps is wide by luck: the bar rises with how many are looked at (near enough Bonferroni at one in twenty).
  const able = groups.filter((g) => g.runs.filter((r) => timed(r.trip)).length >= 5).length, bar = 2 + 0.36 * Math.log(Math.max(1, (able * (able - 1)) / 2));
  const mins = (g: RunGroup) => g.runs.filter((r) => timed(r.trip)).map((r) => r.moving);
  for (let i = 0; i < groups.length; i++) for (const b of groups.slice(i + 1)) {
    const a = groups[i], [x, y] = [mins(a), mins(b)];
    if (!a.minutes || !b.minutes || !differ(x, y, bar)) continue;
    const gap = Math.abs(a.minutes.median - b.minutes.median), [quick, slow] = a.minutes.median < b.minutes.median ? [a, b] : [b, a];
    if (gap >= 1 && gap > (best?.minutes ?? 0)) best = { quick: quick.label, slow: slow.label, minutes: gap, n: [mins(quick).length, mins(slow).length] };
  }
  return best;
}

/** Minutes since leaving, km covered, and km/h between one reading and the next. */
export interface Step { m: number; km: number; kmh: number }
/** A journey as progress. Distance only ever grows, so two that took different roads still compare. */
export function progressOf(points: readonly DayPoint[], start: number): Step[] {
  const out: Step[] = [];
  let km = 0;
  points.forEach(([lon, lat, s], i) => {
    const m = (s * 1000 - start) / 60_000, was = points[i - 1];
    if (!was) { out.push({ m: Math.max(0, m), km: 0, kmh: 0 }); return; }
    const secs = s - was[2];
    if (secs <= 0) return;
    const step = metresBetween(was[1], was[0], lat, lon) / 1000;
    km += step;
    out.push({ m: Math.max(0, m), km: Math.round(km * 100) / 100, kmh: Math.round((step / secs) * 3600) });
  });
  return out;
}

/** The routes made most, for a page that has not been told which. */
export function commonRoutes(trips: readonly LoggedTrip[], max = 12): Array<{ from: string; to: string; fromName: string; toName: string; n: number; minutes: number | null }> {
  const by = new Map<string, LoggedTrip[]>();
  for (const t of trips) if (!t.loop) by.set(`${t.from}|${t.to}`, [...(by.get(`${t.from}|${t.to}`) ?? []), t]);
  return [...by.values()].map((list) => { const runs = runsOf(list), last = list.at(-1)!; return { from: last.from, to: last.to, fromName: last.fromName, toName: last.toName, n: runs.length, minutes: spread(runs.filter((r) => timed(r.trip)).map((r) => r.moving))?.median ?? null }; })
    .filter((r) => r.n >= ENOUGH).sort((a, b) => b.n - a.n).slice(0, max);
}
