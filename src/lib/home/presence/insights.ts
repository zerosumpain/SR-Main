/** Pure, observation-bounded household analysis. No extrapolation across gaps. */
import { metresBetween } from './cluster';
import { analysisFixes, bridgeSleeps, continuous, located, normaliseReadings, usableFix, type Fix, type InsightFix, type InsightPlace, type Trip } from './fixes';
import { movesOf, tripsOfMoves, type Move } from './moves';
import { circularMedianMinute, hhmm } from './stats';
import { LOCAL_TZ, MIN_DWELL_MINS, MIN_JOURNEY_METRES, STILL_RADIUS_M } from './types';

export * from './fixes';

const MINUTE = 60_000;
const DAY = 86_400_000;
export interface InsightPerson { subject: string; displayName: string }
interface Leg { a: Fix; b: Fix; start: number; end: number; moving: boolean; active: boolean }
export interface RouteInsight {
  id: string; subject: string; person: string; fromId: string; toId: string;
  from: string; to: string; samples: number; average: number; median: number; low: number; high: number;
  departure: string; morning: number; mode: string;
  /** Trips far beyond the usual time — an arrival the trail missed. Drawn, never averaged. */
  broken: number;
  /** Every trip, oldest first, for the dot strip. */
  trips: Array<{ start: string; minutes: number; broken: boolean }>;
}
export interface ArrivalInsight {
  id: string; subject: string; person: string; from: string; to: string; toId: string;
  departedAt: string; observedAt: string; eta: string; earliest: string; latest: string;
  minutesLeft: number; samples: number; confidence: 'established' | 'emerging'; returningHome: boolean;
}
export interface PersonInsight extends InsightPerson {
  observed: number; coverage: number; home: number; away: number; wander: number; daylight: number;
  stationary: number; longestStill: number; distanceKm: number; places: number; lastSeen: string | null;
}
/**
 * Where each person is on the trail right now, as the analysis sees it: the
 * place of their last usable fix and since when, or the journey they are on.
 * `placeId` is null between places; `moving` is set once a stay has ended and
 * no new one has begun.
 */
export interface LiveState {
  subject: string; placeId: string | null; since: string | null; lastSeen: string | null;
  moving: { fromId: string; departedAt: string } | null;
}
export interface PresenceInsights {
  generatedAt: string; days: number; people: PersonInsight[]; routes: RouteInsight[]; arrivals: ArrivalInsight[];
  live: LiveState[];
  groups: Array<{ subjects: string[]; names: string[]; minutes: number }>;
  together: number; daily: Array<{ date: string; observed: number; wander: number; daylight: number }>;
}
const dateFmt = new Intl.DateTimeFormat('en-CA', { timeZone: LOCAL_TZ, year: 'numeric', month: '2-digit', day: '2-digit' });
const clockFmt = new Intl.DateTimeFormat('en-GB', { timeZone: LOCAL_TZ, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
const dayFmt = new Intl.DateTimeFormat('en-GB', { timeZone: LOCAL_TZ, weekday: 'short' });
/**
 * What the OWNER called a place, or null: the name he typed, or "Home" for the
 * place he made home. Never the looked-up `suggestedLabel`: a geocoder's label
 * is often the nearest street, and a street name is where somebody is. This is
 * the only place name a platform event may carry (`family.alert`); the pushes
 * to the family's own phones still use `placeTitle`.
 */
export const ownPlaceName = (p: Pick<InsightPlace, 'label' | 'kind'> | undefined): string | null => p?.label?.trim() || (p?.kind === 'home' ? 'Home' : null);
export const placeTitle = (p: InsightPlace | undefined): string => p?.label || p?.suggestedLabel || (p?.kind === 'home' ? 'Home' : 'Unnamed stop');
const round = (n: number) => Math.round(n * 10) / 10;
/** The local date, formatted once per UTC hour — the minute loop asks ~200k times. */
const dateByHour = new Map<number, string>();
function localDateOf(t: number): string {
  const hour = Math.floor(t / 3_600_000);
  let d = dateByHour.get(hour);
  if (d === undefined) {
    if (dateByHour.size > 5_000) dateByHour.clear();
    d = dateFmt.format(hour * 3_600_000); dateByHour.set(hour, d);
  }
  return d;
}
export function percentile(values: number[], q: number): number {
  const v = [...values].sort((a, b) => a - b);
  if (!v.length) return 0;
  const i = (v.length - 1) * q, lo = Math.floor(i);
  return v[lo] + (v[Math.ceil(i)] - v[lo]) * (i - lo);
}
function minuteOfDay(t: number): number {
  const [h, m] = clockFmt.format(t).split(':').map(Number);
  return h * 60 + m;
}
const weekend = (t: number) => ['Sat', 'Sun'].includes(dayFmt.format(t));
/** NOAA fractional-year solar approximation. Geometric daylight, not UV or weather. */
export function inDaylight(at: number, lat: number, lon: number): boolean {
  const d = new Date(at), year = d.getUTCFullYear();
  const day = (at - Date.UTC(year, 0, 1)) / DAY;
  const hour = d.getUTCHours() + d.getUTCMinutes() / 60;
  const g = 2 * Math.PI / ((Date.UTC(year + 1, 0, 1) - Date.UTC(year, 0, 1)) / DAY) * (Math.floor(day) + (hour - 12) / 24);
  const eq = 229.18 * (0.000075 + 0.001868 * Math.cos(g) - 0.032077 * Math.sin(g) - 0.014615 * Math.cos(2 * g) - 0.040849 * Math.sin(2 * g));
  const dec = 0.006918 - 0.399912 * Math.cos(g) + 0.070257 * Math.sin(g) - 0.006758 * Math.cos(2 * g)
    + 0.000907 * Math.sin(2 * g) - 0.002697 * Math.cos(3 * g) + 0.00148 * Math.sin(3 * g);
  const ha = (hour * 60 + eq + 4 * lon) / 4 - 180;
  const rad = Math.PI / 180;
  return Math.sin(lat * rad) * Math.sin(dec) + Math.cos(lat * rad) * Math.cos(dec) * Math.cos(ha * rad) > 0;
}
/** A stop must stay near its first fix, not creep along a road in small steps. */
export function qualifiedStop(rows: InsightFix[], now: Date): Fix[] | null {
  const ordered = [...new Map(rows.map(f => [+f.ts, f])).values()].sort((a, b) => a.ts.getTime() - b.ts.getTime());
  const last = ordered.at(-1);
  if (!last || !usableFix(last, +now) || (last.speedKmh ?? 0) > 3 || +now - +last.ts > 3 * MINUTE) return null;
  const stop: Fix[] = [last];
  for (let i = ordered.length - 2; i >= 0; i--) {
    const f = ordered[i];
    if (!usableFix(f, +now) || !continuous(f, stop[0]) || metresBetween(f.lat, f.lon, last.lat, last.lon) > STILL_RADIUS_M
      || (f.speedKmh != null && f.speedKmh > 3)) break;
    stop.unshift(f);
    if ((+last.ts - +f.ts) / MINUTE >= MIN_DWELL_MINS) return stop;
  }
  return null;
}
/** Metres a phone may move per minute and still be stationary (~1.8 km/h). */
const STILL_STEP_M = 30;
/** Time inside a place, moving or not, that makes it a stay regardless. */
const LINGER_MINS = 25;
/** Two places whose circles overlap: drift at one door "arrives" at the other.
 *  A home drawn at 50 m beside a 200 m street cluster produced a daily
 *  three-minute "trip" between them for every person in the house. */
function adjacent(a: string, b: string, places: InsightPlace[]): boolean {
  const pa = places.find(p => p.id === a), pb = places.find(p => p.id === b);
  return !!pa && !!pb && metresBetween(pa.lat, pa.lon, pb.lat, pb.lon) < pa.radiusM + pb.radiusM;
}
/** Completed trips require a ten-minute stay at both ends, an unbroken trail,
 *  and a real journey: not between overlapping places, not under 300 m. */
export function extractTrips(rows: InsightFix[], places: InsightPlace[], now: Date): { trips: Trip[]; active: Fix[] } {
  const trips: Trip[] = [];
  let origin: string | null = null, pending: Fix[] = [], path: Fix[] = [], prev: Fix | null = null, still = 0;
  for (const raw of [...rows].sort((a, b) => +a.ts - +b.ts)) {
    if (!usableFix(raw, +now)) { origin = null; pending = []; path = []; prev = null; continue; }
    const f = located(raw, places);
    if (prev && +prev.ts === +f.ts) continue;
    if (prev && !continuous(prev, f)) { origin = null; pending = []; path = []; }
    if (origin) path.push(f);
    if (f.placeId && f.placeId === prev?.placeId && pending.length) {
      // Only still minutes make a stay: walking through a wide circle for ten
      // minutes is passing it (the school walk crossed one for 12–16 min every
      // morning and split in two). Lingering — a park, a town centre — still
      // counts once it has gone on long enough.
      const last = pending.at(-1)!, dt = +f.ts - +last.ts;
      if (metresBetween(last.lat, last.lon, f.lat, f.lon) <= Math.max(STILL_STEP_M, dt / MINUTE * STILL_STEP_M)) still += dt;
      pending.push(f);
    } else { pending = f.placeId ? [f] : []; still = 0; }
    if (pending.length && (still >= MIN_DWELL_MINS * MINUTE || +f.ts - +pending[0].ts >= LINGER_MINS * MINUTE)) {
      if (origin && origin !== f.placeId && path.length > 1) {
        const end = +pending[0].ts, start = +path[0].ts;
        const moving = path.filter(p => +p.ts <= end);
        if (end - start >= 2 * MINUTE && end - start <= 4 * 60 * MINUTE && !adjacent(origin, f.placeId!, places)
          && metresBetween(path[0].lat, path[0].lon, pending[0].lat, pending[0].lon) >= MIN_JOURNEY_METRES) {
          const fast = moving.filter(fastFix).length;
          trips.push({ subject: f.subject, from: origin, to: f.placeId!, start, end, minutes: (end - start) / MINUTE,
            mode: fast > moving.length / 3 ? 'vehicle' : 'active', path: moving });
        }
      }
      origin = f.placeId!;
      path = [f];
    } else if (origin === f.placeId) path = [f];
    prev = f;
  }
  return { trips, active: origin && path.length >= 3 && !path.at(-1)?.placeId ? path : [] };
}
/** Trips far beyond a route's usual time missed their arrival (a stay the
 *  trail did not see) — they are shown, never averaged. */
export const BROKEN_TRIP_FACTOR = 3;

/** Durations of the trips that are not broken, judged against the median of all. */
export function cleanDurations(minutes: number[]): { clean: number[]; broken: boolean[] } {
  const median = percentile(minutes, 0.5);
  const broken = minutes.map(m => minutes.length >= 3 && m > median * BROKEN_TRIP_FACTOR);
  return { clean: minutes.filter((_, i) => !broken[i]), broken };
}

function routeKey(t: Trip) { return `${t.subject}:${t.from}:${t.to}:${t.mode}`; }
/** A fix in a vehicle: by its mode when the trail has a moving one, else by
 *  speed. A mode the phone knew wins — a 25 km/h bike ride is not a drive,
 *  and a car crawling in traffic is not a walk. */
function fastFix(p: InsightFix): boolean {
  if (p.mode === 'vehicle' || p.mode === 'rail') return true;
  if (p.mode === 'active' || p.mode === 'walking') return false;
  return (p.speedKmh ?? 0) > 18;
}
/** Match a fix to a historical polyline, returning progress and cross-track distance. */
function progressOn(f: Fix, path: Fix[]): { fraction: number; distance: number } {
  const scale = Math.cos(f.lat * Math.PI / 180), lengths: number[] = [];
  let total = 0;
  for (let i = 1; i < path.length; i++) { lengths.push(metresBetween(path[i - 1].lat, path[i - 1].lon, path[i].lat, path[i].lon)); total += lengths.at(-1)!; }
  let distance = Infinity, along = 0, before = 0;
  for (let i = 1; i < path.length; i++) {
    const a = path[i - 1], b = path[i];
    const ax = (a.lon - f.lon) * scale * 111_320, ay = (a.lat - f.lat) * 111_320;
    const bx = (b.lon - f.lon) * scale * 111_320, by = (b.lat - f.lat) * 111_320;
    const dx = bx - ax, dy = by - ay;
    const t = Math.max(0, Math.min(1, -(ax * dx + ay * dy) / (dx * dx + dy * dy || 1)));
    const d = Math.hypot(ax + dx * t, ay + dy * t);
    if (d < distance) { distance = d; along = before + lengths[i - 1] * t; }
    before += lengths[i - 1];
  }
  return { fraction: total ? along / total : 0, distance };
}
export function predictArrival(active: Fix[], trips: Trip[], places: InsightPlace[], person: InsightPerson, now: Date): ArrivalInsight | null {
  const last = active.at(-1), previous = active.at(-2), first = active[0];
  if (!last || !previous || !first || +now - +last.ts > 3 * MINUTE || +now < +last.ts || !continuous(previous, last)
    || metresBetween(previous.lat, previous.lon, last.lat, last.lon) < 40) return null;
  const mode = fastFix(last) ? 'vehicle' : 'active';
  const grouped = new Map<string, Trip[]>();
  for (const t of trips) {
    const delta = Math.abs(minuteOfDay(t.start) - minuteOfDay(+first.ts));
    if (t.subject !== person.subject || t.from !== first.placeId || t.mode !== mode || weekend(t.start) !== weekend(+first.ts)
      || Math.min(delta, 1440 - delta) > 90) continue;
    const list = grouped.get(t.to) ?? []; list.push(t); grouped.set(t.to, list);
  }
  const matches: Array<{ to: string; samples: Trip[]; fraction: number }> = [];
  for (const [to, samples] of grouped) {
    if (samples.length < 3) continue;
    const dest = places.find(p => p.id === to);
    if (!dest) continue;
    const before = metresBetween(previous.lat, previous.lon, dest.lat, dest.lon);
    const after = metresBetween(last.lat, last.lon, dest.lat, dest.lon);
    if (before - after < 20 || after < dest.radiusM) continue;
    const fits = samples.map(t => ({ current: progressOn(last, t.path), previous: progressOn(previous, t.path) }))
      .filter(p => p.current.distance <= Math.max(150, (last.accuracyM ?? 0) * 2) && p.current.fraction > p.previous.fraction + 0.005);
    if (fits.length < 3 || fits.length < samples.length * 0.6) continue;
    const fraction = percentile(fits.map(p => p.current.fraction), 0.5);
    if (fraction < 0.08 || fraction > 0.98) continue;
    matches.push({ to, samples, fraction });
  }
  // Two plausible destinations on the same road are ambiguity, not two notifications.
  if (matches.length !== 1) return null;
  const match = matches[0], durations = cleanDurations(match.samples.map(t => t.minutes)).clean;
  const elapsed = (+now - +first.ts) / MINUTE;
  const usual = percentile(durations, 0.5);
  if (elapsed > percentile(durations, 0.9) * 1.75) return null;
  const remaining = Math.max(1, usual * (1 - match.fraction) - (+now - +last.ts) / MINUTE);
  const low = Math.max(1, percentile(durations, 0.1) * (1 - match.fraction) - 2);
  const high = Math.max(remaining + 2, percentile(durations, 0.9) * (1 - match.fraction) + 2);
  const dest = places.find(p => p.id === match.to)!;
  return { id: `${person.subject}:${+first.ts}`, subject: person.subject, person: person.displayName,
    from: placeTitle(places.find(p => p.id === first.placeId)), to: placeTitle(dest), toId: dest.id,
    departedAt: first.ts.toISOString(), observedAt: last.ts.toISOString(), eta: new Date(+now + remaining * MINUTE).toISOString(),
    earliest: new Date(+now + Math.min(low, remaining) * MINUTE).toISOString(), latest: new Date(+now + high * MINUTE).toISOString(),
    minutesLeft: Math.round(remaining), samples: durations.length, confidence: durations.length >= 8 ? 'established' : 'emerging', returningHome: dest.kind === 'home' };
}
/** The place of the last usable fix and when the unbroken stay there began. PURE. */
export function liveState(subject: string, fixes: InsightFix[], active: Fix[], places: InsightPlace[], now: Date): LiveState {
  const usable = fixes.filter((f): f is Fix => usableFix(f, +now));
  const last = usable.at(-1);
  const state: LiveState = { subject, placeId: null, since: null, lastSeen: last?.ts.toISOString() ?? null, moving: null };
  if (active.length >= 3 && active[0].placeId) state.moving = { fromId: active[0].placeId, departedAt: active[0].ts.toISOString() };
  if (!last) return state;
  const here = located(last, places).placeId;
  if (!here || state.moving) return state;
  let since = last;
  for (let i = usable.length - 2; i >= 0; i--) {
    const f = usable[i];
    if (!continuous(f, since) || located(f, places).placeId !== here) break;
    since = f;
  }
  return { ...state, placeId: here, since: since.ts.toISOString() };
}
/** Trips grouped into learned routes, busiest first. PURE — the analysis and
 *  the forecast's backtest (`forecast-eval.ts`) build routes the same way. */
export function routesOf(allTrips: Trip[], places: InsightPlace[], people: InsightPerson[]): RouteInsight[] {
  const routes = new Map<string, Trip[]>();
  for (const t of allTrips) { const key = routeKey(t), list = routes.get(key) ?? []; list.push(t); routes.set(key, list); }
  return [...routes].map(([id, list]): RouteInsight => {
    const first = list[0], { clean: values, broken } = cleanDurations(list.map(t => t.minutes));
    const morning = list.filter(t => minuteOfDay(t.start) >= 480 && minuteOfDay(t.start) < 540 && !weekend(t.start)).length;
    return { id, subject: first.subject, person: people.find(p => p.subject === first.subject)?.displayName ?? first.subject,
      fromId: first.from, toId: first.to, from: placeTitle(places.find(p => p.id === first.from)), to: placeTitle(places.find(p => p.id === first.to)),
      samples: list.length, average: round(values.reduce((a, b) => a + b, 0) / values.length), median: round(percentile(values, 0.5)),
      low: round(percentile(values, 0.1)), high: round(percentile(values, 0.9)), mode: first.mode,
      departure: hhmm(circularMedianMinute(list.map(t => minuteOfDay(t.start)))), morning,
      broken: broken.filter(Boolean).length,
      trips: list.map((t, i) => ({ start: new Date(t.start).toISOString(), minutes: round(t.minutes), broken: broken[i] })) };
  }).sort((a, b) => b.samples - a.samples);
}
/** One person's trips from their (normalised) rows, with a sleeping app phone's
 *  stays put back first. The trips are read off the stays (`moves.ts`), so a hole
 *  in the trail does not lose the journey; `active`, the journey under way, still
 *  needs an unbroken one. The summaries are NOT bridged: a silence is still
 *  unobserved time there. PURE. */
export function tripsFrom(rows: InsightFix[], places: InsightPlace[], now: Date): { trips: Trip[]; active: Fix[]; moves: Move[] } {
  const fixes = analysisFixes(bridgeSleeps(rows, places, now), now), moves = movesOf(fixes, places, now);
  return { trips: tripsOfMoves(moves), active: extractTrips(fixes, places, now).active, moves };
}
export function analysePresence(rows: InsightFix[], places: InsightPlace[], people: InsightPerson[], now: Date, days: number): PresenceInsights {
  const start = +now - days * DAY;
  rows = normaliseReadings(rows);
  const daily = new Map<string, { date: string; observed: number; wander: number; daylight: number }>();
  const legsByPerson = new Map<string, Leg[]>(), allTrips: Trip[] = [], activeByPerson = new Map<string, Fix[]>();
  const summaries: PersonInsight[] = [], live: LiveState[] = [];
  for (const person of people) {
    const mine = rows.filter(f => f.subject === person.subject && +f.ts >= start && +f.ts <= +now);
    const fixes = analysisFixes(mine, now);
    const { trips, active } = tripsFrom(mine, places, now); allTrips.push(...trips); activeByPerson.set(person.subject, active);
    live.push(liveState(person.subject, fixes, active, places, now));
    const summary: PersonInsight = { ...person, observed: 0, coverage: 0, home: 0, away: 0, wander: 0, daylight: 0,
      stationary: 0, longestStill: 0, distanceKm: 0, places: 0, lastSeen: null };
    const visited = new Set<string>(), legs: Leg[] = [];
    let still = 0;
    for (let i = 0; i < fixes.length; i++) {
      const a = fixes[i], b = fixes[i + 1];
      if (usableFix(a, +now)) summary.lastSeen = a.ts.toISOString();
      if (!b || !usableFix(a, +now) || !usableFix(b, +now) || !continuous(a, b)) { still = 0; continue; }
      const distance = metresBetween(a.lat, a.lon, b.lat, b.lon), mins = (+b.ts - +a.ts) / MINUTE;
      const speed = distance / mins * 0.06;
      const moving = distance > STILL_RADIUS_M || (distance > Math.max(25, (a.accuracyM ?? 25) + (b.accuracyM ?? 25)) && (b.speedKmh ?? speed) >= 1.5);
      const active = moving && speed >= 1.5 && speed < 18 && !['vehicle', 'rail'].includes(b.mode ?? '') && (b.speedKmh ?? speed) < 18;
      const atHome = a.isHome === true && b.isHome === true;
      const away = a.isHome === false && b.isHome === false;
      summary.observed += mins;
      if (atHome) summary.home += mins;
      if (away) summary.away += mins;
      if (active && away) summary.wander += mins;
      if (!moving) { summary.stationary += mins; still += mins; summary.longestStill = Math.max(summary.longestStill, still); }
      else { still = 0; summary.distanceKm += distance / 1000; }
      const loc = located(a, places);
      if (!moving && loc.placeId) visited.add(loc.placeId);
      // Minute subdivisions handle sunrise and local midnight without crediting a whole long leg to one day.
      for (let t = +a.ts; t < +b.ts; t += MINUTE) {
        const end = Math.min(+b.ts, t + MINUTE), dt = (end - t) / MINUTE;
        const date = localDateOf((t + end) / 2);
        const d = daily.get(date) ?? { date, observed: 0, wander: 0, daylight: 0 };
        d.observed += dt;
        if (active && away) d.wander += dt;
        if (active && away && inDaylight((t + end) / 2, a.lat, a.lon)) { summary.daylight += dt; d.daylight += dt; }
        daily.set(date, d);
      }
      legs.push({ a, b, start: +a.ts, end: +b.ts, moving, active });
    }
    summary.coverage = summary.observed / (days * 1440);
    summary.places = visited.size;
    for (const key of ['observed', 'home', 'away', 'wander', 'daylight', 'stationary', 'longestStill', 'distanceKm'] as const) summary[key] = round(summary[key]);
    summaries.push(summary); legsByPerson.set(person.subject, legs);
  }
  // Sweep interval boundaries once. Shared minutes are union time, never the sum of all pairs.
  const events: Array<{ t: number; subject: string; leg: Leg | null }> = [];
  for (const [subject, legs] of legsByPerson) for (const leg of legs) { events.push({ t: leg.start, subject, leg }, { t: leg.end, subject, leg: null }); }
  events.sort((a, b) => a.t - b.t || Number(!!a.leg) - Number(!!b.leg));
  const active = new Map<string, Leg>(), groups = new Map<string, number>();
  let together = 0;
  for (let i = 0; i < events.length;) {
    const t = events[i].t;
    while (i < events.length && events[i].t === t) { const e = events[i++]; if (e.leg) active.set(e.subject, e.leg); else active.delete(e.subject); }
    const next = events[i]?.t;
    if (!next) break;
    const candidates = [...active.entries()].filter(([, l]) => (l.a.accuracyM ?? 0) <= 75 && (l.b.accuracyM ?? 0) <= 75);
    const remaining = [...candidates]; let shared = false;
    while (remaining.length) {
      const group = [remaining.shift()!];
      for (let k = remaining.length - 1; k >= 0; k--) {
        const candidate = remaining[k];
        if (group.every(([, l]) => metresBetween(l.a.lat, l.a.lon, candidate[1].a.lat, candidate[1].a.lon) <= 75
          && metresBetween(l.b.lat, l.b.lon, candidate[1].b.lat, candidate[1].b.lon) <= 75)) group.push(...remaining.splice(k, 1));
      }
      if (group.length >= 2) { const key = group.map(([s]) => s).sort().join('|'); groups.set(key, (groups.get(key) ?? 0) + (next - t) / MINUTE); shared = true; }
    }
    if (shared) together += (next - t) / MINUTE;
  }
  return { generatedAt: now.toISOString(), days, people: summaries, live, together: round(together),
    daily: [...daily.values()].sort((a, b) => a.date.localeCompare(b.date)).map(d => ({ ...d, observed: round(d.observed), wander: round(d.wander), daylight: round(d.daylight) })),
    groups: [...groups].map(([key, minutes]) => ({ subjects: key.split('|'), names: key.split('|').map(s => people.find(p => p.subject === s)?.displayName ?? s), minutes: round(minutes) })).sort((a, b) => b.minutes - a.minutes),
    routes: routesOf(allTrips, places, people),
    arrivals: people.map(p => predictArrival(activeByPerson.get(p.subject) ?? [], allTrips, places, p, now)).filter((a): a is ArrivalInsight => a != null) };
}
