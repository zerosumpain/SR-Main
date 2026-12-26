import { describe, expect, it } from 'vitest';
import type { InsightFix } from './insights';
import type { PatternPlace } from './patterns';
import { afterMerges, againstUsual, findTrip, matching, mergeLog, readHousehold, readTripId, sharedTrips, stepsOn, tripId, type LoggedDay, type LoggedTrip } from './trip-log';

const MIN = 60_000;
const places: PatternPlace[] = [
  { id: 'home', label: 'Home', kind: 'home', lat: 51.5, lon: -0.12, radiusM: 100 },
  { id: 'school', label: 'Sample College', kind: 'school', lat: 51.59, lon: -0.12, radiusM: 100 },
];
const fix = (subject: string, t: number, lat: number, extra: Partial<InsightFix> = {}): InsightFix =>
  ({ subject, ts: new Date(t), lat, lon: -0.12, accuracyM: 10, readingAgeS: 0, isHome: lat === 51.5, speedKmh: 0, mode: 'still', ...extra });
function schoolDay(subject: string, day: string): InsightFix[] {
  const d0 = Date.parse(`${day}T00:00:00Z`), leave = d0 + 7 * 60 * MIN, back = d0 + 15 * 60 * MIN, out: InsightFix[] = [];
  for (let t = d0; t <= leave; t += 2 * MIN) out.push(fix(subject, t, 51.5));
  for (let m = 2; m <= 16; m += 2) out.push(fix(subject, leave + m * MIN, 51.5 + 0.005 * m, { speedKmh: 33, mode: 'vehicle', isHome: false }));
  for (let t = leave + 18 * MIN; t <= back; t += 2 * MIN) out.push(fix(subject, t, 51.59));
  for (let m = 2; m <= 16; m += 2) out.push(fix(subject, back + m * MIN, 51.59 - 0.005 * m, { speedKmh: 33, mode: 'vehicle', isHome: false }));
  for (let t = back + 18 * MIN; t < d0 + 23 * 60 * MIN; t += 2 * MIN) out.push(fix(subject, t, 51.5));
  return out;
}
const T = Date.parse('2026-11-10T08:00:00Z');
const trip = (over: Partial<LoggedTrip> = {}): LoggedTrip => {
  const start = over.start ?? T;
  return {
    id: tripId(over.subject ?? 'alex', start), subject: 'alex', from: 'home', to: 'school', fromName: 'Home', toName: 'Sample College', category: 'school', start, end: start + 18 * MIN, date: new Date(start).toISOString().slice(0, 10), weekday: 1, leftMin: 480,
    minutes: 18, km: 10, how: 'vehicle', timing: 'seen', loop: false, reachKm: 10, via: [], stoppedMins: 0, activeMins: 0, daylightMins: 0, stay: 400, stayActiveMins: 0, stops: [], with: [], met: [], ...over,
  };
};
const day = (over: Partial<LoggedDay> = {}): LoggedDay => ({ subject: 'alex', date: '2026-11-10', observed: 1000, active: 10, daylight: 5, walkKm: 1, vehicle: 30, vehicleKm: 20, out: 400, trips: 2, firstOut: 480, lastHome: 960, ...over });

describe('the household read', () => {
  it('writes both journeys of a school day, who shared them, and how long they stayed', async () => {
    const rows = ['alex', 'sam'].flatMap((s) => schoolDay(s, '2026-11-10'));
    const { trips, days } = await readHousehold(rows, places, [{ subject: 'alex' }, { subject: 'sam' }], new Date('2026-11-11T12:00:00Z'), 'home');
    const mine = trips.filter((t) => t.subject === 'alex');
    expect(mine.map((t) => `${t.fromName}>${t.toName}`)).toEqual(['Home>Sample College', 'Sample College>Home']);
    expect(mine[0]).toMatchObject({ with: ['sam'], met: ['sam'], how: 'vehicle', category: 'school', date: '2026-11-10', weekday: 1 });
    expect(mine[0].stay).toBeGreaterThan(440);
    expect(mine[0].stay).toBeLessThan(480);
    expect(days.find((d) => d.subject === 'alex')).toMatchObject({ trips: 2, active: 0 });
    expect(new Set(trips.map((t) => t.id)).size).toBe(trips.length);
  });
  it('gives the same journey the same id however much of the trail it reads', async () => {
    const all = ['2026-11-09', '2026-11-10'].flatMap((d) => schoolDay('alex', d)), now = new Date('2026-11-11T12:00:00Z'), who = [{ subject: 'alex' }];
    const long = await readHousehold(all, places, who, now, 'home'), short = await readHousehold(schoolDay('alex', '2026-11-10'), places, who, now, 'home');
    expect(long.trips.filter((t) => t.date === '2026-11-10').map((t) => t.id)).toEqual(short.trips.map((t) => t.id));
  });
});

describe('ids', () => {
  it('reads its own back, and nothing else', () => {
    expect(readTripId(tripId('alex', T))).toEqual({ subject: 'alex', start: T });
    for (const bad of ['', 'alex', 'alex-', '../../etc-abcd', 'alex-0000', "a'; drop-table"]) expect(readTripId(bad), bad).toBeNull();
  });
  it('finds a journey whose time has since moved a little, and not another person\'s', () => {
    const t = trip();
    expect(findTrip([t], tripId('alex', T + 4 * MIN))).toBe(t);
    expect(findTrip([t], tripId('sam', T))).toBeNull();
    expect(findTrip([t], tripId('alex', T + 60 * MIN))).toBeNull();
  });
});

describe('keeping the log', () => {
  it('never loses a day to a trail that has been thinned', () => {
    const kept = { trips: [trip()], days: [day({ steps: 9000 })] };
    expect(mergeLog(kept, { trips: [], days: [day({ observed: 100, trips: 0 })] }, '2026-11-01', '2026-11-30')).toEqual(kept);
  });
  it('takes the fuller read, and keeps what the app said of the day', () => {
    const next = trip({ start: T + MIN });
    const out = mergeLog({ trips: [trip()], days: [day({ steps: 9000 })] }, { trips: [next], days: [day({ observed: 1100, active: 44 })] }, '2026-11-01', '2026-11-30');
    expect(out.trips).toEqual([next]);
    expect(out.days).toEqual([expect.objectContaining({ observed: 1100, active: 44, steps: 9000 })]);
  });
  it('leaves days outside the span it was asked for alone', () => {
    const kept = { trips: [trip()], days: [day()] };
    expect(mergeLog(kept, { trips: [], days: [day({ observed: 1400 })] }, '2026-11-11', '2026-11-30')).toEqual(kept);
  });
});

describe('finding and comparing', () => {
  const list = [trip(), trip({ subject: 'sam', start: T + MIN, with: ['alex'], how: 'walk' }), trip({ start: T + 86_400_000, weekday: 2, from: 'school', to: 'home', category: 'home' })];
  it('filters by person, place at either end, weekday, how and company', () => {
    expect(matching(list, {})).toHaveLength(3);
    expect(matching(list, { person: 'alex' })).toHaveLength(2);
    expect(matching(list, { place: 'school' })).toHaveLength(3);
    expect(matching(list, { weekday: 0 })).toHaveLength(0);
    expect(matching(list, { how: 'walk', with: 'alex' })).toHaveLength(1);
    expect(matching(list, { from: '2026-11-11' })).toHaveLength(1);
  });
  it('finds a trip by a café inside the place it went to', () => {
    const t = trip({ category: 'shops', stops: [{ name: 'A café', category: 'food', start: T, minutes: 20 }] });
    expect(matching([t], { category: 'food' })).toEqual([t]);
  });
  it('compares only with the same way there, and leaves guessed times out of the usual', () => {
    const runs = [10, 20, 30, 40].map((n, i) => trip({ start: T - (i + 1) * 86_400_000, minutes: n, timing: i === 3 ? 'rough' : 'seen' }));
    const u = againstUsual([...runs, trip({ start: T - 9 * 86_400_000, how: 'walk', minutes: 90 })], trip({ minutes: 26 }));
    expect(u.runs).toHaveLength(4);
    expect(u.minutes).toMatchObject({ median: 20 });
    expect(u.slower).toBe(6);
    expect(u.first).toBe(false);
  });
  it('reads one car as one journey, and the same road an hour later as another', () => {
    const a = trip({ with: ['sam'] }), b = trip({ subject: 'sam', start: T + MIN, with: ['alex'] }), c = trip({ subject: 'jo', start: T + 60 * MIN });
    expect(sharedTrips([a, b, c]).map((g) => g.map((t) => t.subject))).toEqual([['alex', 'sam'], ['jo']]);
    expect(sharedTrips([a, trip({ subject: 'jo', start: T + MIN })])).toHaveLength(2);
  });
  it('reads a place since merged into another as that one', () => {
    const into = new Map([['old', 'mid'], ['mid', 'school']]);
    expect(afterMerges([trip({ to: 'old', via: ['mid', 'x'] }), trip({ from: 'old', to: 'school' }), trip({ from: 'home', to: 'home', loop: true })], into).map((t) => [t.from, t.to, t.via])).toEqual([['home', 'school', ['school', 'x']], ['home', 'home', []]]);
    expect(afterMerges([trip({ to: 'a' })], new Map([['a', 'b'], ['b', 'a']]))).toHaveLength(1);
  });
  it('says nothing is usual after two times', () => expect(againstUsual([trip({ start: T - 86_400_000 }), trip({ start: T - 2 * 86_400_000 })], trip()).minutes).toBeNull());
  it('never gives a walk more steps than the day had', () => {
    expect(stepsOn({ activeMins: 20, how: 'walk' }, null)).toBe(2000);
    expect(stepsOn({ activeMins: 20, how: 'walk' }, 900)).toBe(900);
    expect(stepsOn({ activeMins: 1, how: 'vehicle' }, 5000)).toBeNull();
  });
});

describe('somebody deleting their data', () => {
  it('takes them out of their own days and everybody else\'s company', async () => {
    const { without, aheadWithout } = await import('./trip-log-forget');
    const out = without({ trips: [trip(), trip({ subject: 'sam', start: T + MIN, with: ['alex'], met: ['alex', 'jo'] })], days: [day(), day({ subject: 'sam' })] }, 'alex');
    expect(out.trips).toEqual([expect.objectContaining({ subject: 'sam', with: [], met: ['jo'] })]);
    expect(out.days.map((d) => d.subject)).toEqual(['sam']);
    expect(JSON.stringify(out)).not.toContain('alex"');
    const ahead = aheadWithout({ lapsed: [], days: [{ date: '2026-11-24', weekday: 1, off: null, away: null, expected: [{ subject: 'alex', with: [] }, { subject: 'sam', with: ['alex'] }], house: [{}], out: { alex: {}, sam: {} }, empty: [{}], full: [] }] } as never, 'alex');
    expect(JSON.stringify(ahead)).not.toContain('alex');
  });
});
