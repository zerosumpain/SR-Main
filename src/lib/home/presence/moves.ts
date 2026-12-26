// src/lib/home/presence/moves.ts
//
// Every journey between two stays, read off the STAYS rather than off an
// unbroken trail. PURE.
//
// `extractTrips` needs readings no more than ten minutes apart from one stay to
// the next. From 2026-10-20 the app sent a burst of fixes every five minutes or
// so and little between, so most journeys had a hole in them somewhere and were
// thrown away whole: by December five people made 83 trips where their stays
// said 255, and the forecast that learns from trips foresaw none of them.
//
// A stay survives a hole. So: where someone was, then where they were next, is a
// journey, and what was seen on the way says when it began and ended. When the
// trail was silent at either end the time is worked back from the first (or on
// from the last) reading at the speed it was moving, and the move says how well
// it is known (`timing`). Nothing is invented: no two stays, no journey.

import { metresBetween } from './cluster';
import { bridgeSleeps, analysisFixes, continuous, located, usableFix, type Fix, type InsightFix, type InsightPlace, type Trip } from './fixes';
import { MIN_DWELL_MINS, MIN_JOURNEY_METRES, STILL_RADIUS_M, VISIT_MAX_GAP_MINS } from './types';

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;
/** A stay longer than this between two moves is a trail that lost them, not a stay. */
const MAX_STAY_MS = 20 * HOUR;
const MAX_HOME_STAY_MS = 4 * DAY;
/** Silence at an end of a journey longer than this and its time is worked out, not read. */
const SEEN_GAP_MS = 10 * MINUTE;
/** Both ends inside this: the time is good enough to learn a journey's length from. */
const CLOSE_MS = 6 * MINUTE;
/** The longest journey learned from. A flight is a move, and not a routine. */
const MAX_TRIP_MS = 4 * HOUR;
/** And the longest that is a journey at all. */
const MAX_MOVE_MS = 16 * HOUR;
/** Silent the whole way for longer than the journey takes by this much: that they moved is known, when is not. */
const MAX_UNKNOWN_MS = 3 * HOUR;
/** And by this much, the time is too loose to learn from. */
const MAX_LEARN_SLACK_MINS = 60;
/** Out and back with no stay: this far past the edge, for this long. */
const LOOP_METRES = 300;
const LOOP_MS = 8 * MINUTE;
/** Still this long on the way, somewhere with no name, and it was not one journey. */
const STOP_MS = MIN_DWELL_MINS * MINUTE;

export interface Stay {
  placeId: string;
  start: number;
  end: number;
  points: Fix[];
}

/** `seen`: read off the trail. `close`: worked out, within a few minutes. `rough`: one end was silent for longer. */
export type Timing = 'seen' | 'close' | 'rough';
export type How = 'walk' | 'active' | 'vehicle';

export interface Move {
  subject: string;
  from: string;
  to: string;
  start: number;
  end: number;
  minutes: number;
  /** Along the readings; between far-apart ones, a straight line. Never less than the crow flies. */
  km: number;
  how: How;
  timing: Timing;
  /** Minutes the departure could be earlier by: the silence it was worked back out of. */
  slackMins: number;
  /** Out and back to the same place, with no stay between: a dog walk, a school drop. */
  loop: boolean;
  /** How far out a loop got, km. */
  reachKm: number;
  /** Known places touched for less than a stay, in order. */
  via: string[];
  /** The longest time still on the way, away from any known place, minutes. */
  stoppedMins: number;
  path: Fix[];
}

/** Every fix put in its place, once: null is one that cannot be used. */
export const placed = (fixes: InsightFix[], places: InsightPlace[], now: Date): Array<Fix | null> =>
  fixes.map((f) => (usableFix(f, +now) ? located(f, places) : null));

/** Unbroken runs inside one place, in time order. */
export function runsOf(fixes: Array<Fix | null>): Stay[] {
  const runs: Stay[] = [];
  let run: Stay | null = null, prev: Fix | null = null;
  for (const f of fixes) {
    if (!f) { run = null; prev = null; continue; }
    if (prev && !continuous(prev, f)) run = null;
    if (f.placeId) {
      if (run && run.placeId === f.placeId) { run.end = +f.ts; run.points.push(f); }
      else { run = { placeId: f.placeId, start: +f.ts, end: +f.ts, points: [f] }; runs.push(run); }
    } else run = null;
    prev = f;
  }
  return runs;
}

/**
 * Runs gathered into stays: two at one place with nowhere else between them and
 * under `VISIT_MAX_GAP_MINS` apart are one. A walk round the park leaves its
 * circle and comes back.
 */
export function staysOf(runs: Stay[], isHome: (placeId: string) => boolean): Stay[] {
  const out: Stay[] = [];
  for (const r of runs) {
    const last = out.at(-1), cap = isHome(r.placeId) ? MAX_HOME_STAY_MS : MAX_STAY_MS;
    if (last && last.placeId === r.placeId && r.start - last.end <= VISIT_MAX_GAP_MINS * MINUTE && r.end - last.start <= cap) { last.end = r.end; last.points.push(...r.points); }
    else out.push({ ...r, points: [...r.points] });
  }
  return out;
}

/** Metres a minute someone covers over a distance, when nothing says how fast they went. */
const usualPace = (metres: number) => (metres < 1200 ? 75 : metres < 8_000 ? 400 : metres < 40_000 ? 800 : 1300);
const paceOf = (f: Fix, metres: number) => {
  const own = ((f.speedKmh ?? 0) * 1000) / 60;
  return own > 50 ? own : usualPace(metres);
};
const outside = (f: Fix, p: InsightPlace) => Math.max(0, metresBetween(f.lat, f.lon, p.lat, p.lon) - p.radiusM);

function lengthKm(path: Fix[]): number {
  let m = 0;
  for (let i = 1; i < path.length; i++) m += metresBetween(path[i - 1].lat, path[i - 1].lon, path[i].lat, path[i].lon);
  return m / 1000;
}

/** By what the phone said it was doing where it said, and by how fast it got there. */
function howOf(path: Fix[], km: number, minutes: number): How {
  const said = path.filter((f) => f.mode && !['still', 'unknown'].includes(f.mode));
  const fast = path.filter((f) => f.mode === 'vehicle' || f.mode === 'rail' || (f.mode !== 'active' && f.mode !== 'walking' && (f.speedKmh ?? 0) > 18)).length;
  const kmh = minutes > 0 ? (km / minutes) * 60 : 0;
  if (fast > Math.max(1, path.length / 3) || kmh > 22) return 'vehicle';
  const walking = said.filter((f) => f.mode === 'walking').length;
  return kmh <= 7 && (walking >= said.length / 2 || kmh <= 6) ? 'walk' : 'active';
}

/** The longest spell still on the way: near one spot, nowhere known. */
function longestStop(path: Fix[]): number {
  let best = 0;
  for (let i = 0; i < path.length; i++) {
    if (path[i].placeId) continue;
    let j = i;
    while (j + 1 < path.length && !path[j + 1].placeId && metresBetween(path[i].lat, path[i].lon, path[j + 1].lat, path[j + 1].lon) <= STILL_RADIUS_M) j++;
    best = Math.max(best, +path[j].ts - +path[i].ts);
    if (j > i) i = j;
  }
  // A silence it hardly moved in is a stop as well: the phone was asleep.
  for (let i = 0; i + 1 < path.length; i++) {
    const a = path[i], b = path[i + 1], gap = +b.ts - +a.ts;
    if (!(a.placeId && a.placeId === b.placeId) && gap > SEEN_GAP_MS && metresBetween(a.lat, a.lon, b.lat, b.lon) / (gap / MINUTE) < 30) best = Math.max(best, gap);
  }
  return best;
}

/** One person's moves from their fixes (normalised, sleeps bridged, at the analysis cadence). PURE. */
export function movesOf(fixes: InsightFix[], places: InsightPlace[], now: Date): Move[] {
  const byId = new Map(places.map((p) => [p.id, p]));
  const isHome = (id: string) => byId.get(id)?.kind === 'home';
  const all = placed(fixes, places, now), runs = runsOf(all);
  const long = (s: Stay) => s.end - s.start >= MIN_DWELL_MINS * MINUTE;
  const stays = staysOf(runs, isHome).filter(long);
  const usable = all.filter((f): f is Fix => !!f);
  const from = (t: number) => { let lo = 0, hi = usable.length; while (lo < hi) { const m = (lo + hi) >> 1; if (+usable[m].ts <= t) lo = m + 1; else hi = m; } return lo; };
  const between = (a: number, b: number) => { const out: Fix[] = []; for (let i = from(a); i < usable.length && +usable[i].ts < b; i++) out.push(usable[i]); return out; };
  const subject = fixes[0]?.subject ?? '';
  const out: Move[] = [];

  const build = (a: { placeId: string; end: number; points: Fix[] }, b: { placeId: string; start: number; points: Fix[] }): Move | null => {
    const pa = byId.get(a.placeId), pb = byId.get(b.placeId);
    if (!pa || !pb) return null;
    const loop = a.placeId === b.placeId;
    const crow = metresBetween(pa.lat, pa.lon, pb.lat, pb.lon);
    // Standing in the way of a wide circle's edge is not a journey between overlapping places.
    if (!loop && (crow < pa.radiusM + pb.radiusM || crow < MIN_JOURNEY_METRES)) return null;
    const way = between(a.end, b.start);
    const first = way[0], last = way.at(-1);
    let start = a.end, end = b.start;
    if (first && +first.ts - a.end > SEEN_GAP_MS) { const m = outside(first, pa); start = Math.max(a.end, +first.ts - (m / paceOf(first, m)) * MINUTE); }
    if (last && b.start - +last.ts > SEEN_GAP_MS) { const m = outside(last, pb); end = Math.min(b.start, +last.ts + (m / paceOf(last, m)) * MINUTE); }
    let timing: Timing = 'seen', slackMins = 0;
    if (!first) {
      const took = (crow / usualPace(crow)) * MINUTE;
      // Silent all the way: it slept at one place and woke at the other, so it left as late as it could have.
      if (end - start > took + MAX_UNKNOWN_MS) return null;
      if (end - start > Math.max(SEEN_GAP_MS, took * 1.6)) { slackMins = (end - start - took) / MINUTE; start = end - took; timing = 'rough'; } else timing = end - start <= SEEN_GAP_MS ? 'seen' : 'close';
    } else {
      const worked = Math.max(start === a.end ? 0 : +first.ts - start, end === b.start ? 0 : end - +last!.ts);
      if (worked) timing = worked <= CLOSE_MS ? 'close' : 'rough';
      // A long silence in the middle does not move either end.
    }
    if (end - start < MINUTE || end - start > MAX_MOVE_MS) return null;
    const path = [a.points.at(-1)!, ...way, b.points[0]];
    const reach = Math.max(0, ...way.map((f) => outside(f, pa)));
    if (loop && (reach < LOOP_METRES || end - start < LOOP_MS)) return null;
    const km = Math.max(lengthKm(path), loop ? (reach * 2) / 1000 : crow / 1000), minutes = (end - start) / MINUTE;
    const via: string[] = [];
    for (const r of runs) if (r.start > a.end && r.end < b.start && r.placeId !== a.placeId && r.placeId !== b.placeId && r.end - r.start >= 2 * MINUTE && via.at(-1) !== r.placeId) via.push(r.placeId);
    return { subject, from: a.placeId, to: b.placeId, start, end, minutes, km, how: howOf(way, km, minutes), timing, slackMins, loop, reachKm: reach / 1000, via, stoppedMins: longestStop(way) / MINUTE, path };
  };

  for (let i = 0; i + 1 < stays.length; i++) {
    const a = stays[i], b = stays[i + 1];
    const m = build(a, b);
    if (m) out.push(m);
  }
  // Out and back inside a stay: the merge above closed over it.
  const nextAt = new Map<string, number>(), again = runs.map(() => -1);
  for (let i = runs.length - 1; i >= 0; i--) { again[i] = nextAt.get(runs[i].placeId) ?? -1; nextAt.set(runs[i].placeId, i); }
  for (let i = 0; i + 1 < runs.length; i++) {
    const a = runs[i], j = again[i];
    if (j < 0 || !stays.some((s) => s.placeId === a.placeId && s.start <= a.start && s.end >= runs[j].end)) continue;
    const m = build(a, runs[j]);
    if (m) out.push(m);
  }
  return out.sort((x, y) => x.start - y.start);
}

/**
 * The moves the forecast learns from, in the shape it has always read. Not out
 * and back, not a flight, and not one with a stop on the way that was a stay
 * somewhere with no name.
 */
export function tripsOfMoves(moves: Move[]): Trip[] {
  return moves.filter((m) => !m.loop && m.end - m.start <= MAX_TRIP_MS && m.minutes >= 2 && m.slackMins <= MAX_LEARN_SLACK_MINS && m.stoppedMins * MINUTE < STOP_MS)
    .map((m) => ({ subject: m.subject, from: m.from, to: m.to, start: m.start, end: m.end, minutes: m.minutes, mode: m.how === 'vehicle' ? 'vehicle' : 'active', path: m.path }));
}

/** One person's moves from their normalised rows. PURE. */
export const movesFrom = (rows: InsightFix[], places: InsightPlace[], now: Date): Move[] =>
  movesOf(analysisFixes(bridgeSleeps(rows, places, now), now), places, now);
