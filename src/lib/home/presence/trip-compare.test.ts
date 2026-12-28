import { describe, expect, it } from 'vitest';
import type { DayPoint } from './companion-accounts';
import { commonRoutes, differenceIn, progressOf, runsOf, splitRuns, usualWay, wayOf } from './trip-compare';
import { tripId, type LoggedTrip } from './trip-log';

const MIN = 60_000, DAY = 86_400_000;
/** A Monday, eight in the morning. */
const T = Date.parse('2026-11-09T08:00:00Z');
const trip = (over: Partial<LoggedTrip> = {}): LoggedTrip => {
  const start = over.start ?? T, minutes = over.minutes ?? 20, subject = over.subject ?? 'alex';
  return {
    id: tripId(subject, start), subject, from: 'home', to: 'club', fromName: 'Home', toName: 'Sample Club', category: 'sport', start, end: start + minutes * MIN, date: new Date(start).toISOString().slice(0, 10), weekday: (new Date(start).getUTCDay() + 6) % 7, leftMin: new Date(start).getUTCHours() * 60 + new Date(start).getUTCMinutes(),
    minutes, km: 10, how: 'vehicle', timing: 'seen', loop: false, reachKm: 10, via: [], stoppedMins: 0, activeMins: 0, daylightMins: 0, stay: 60, stayActiveMins: 0, stops: [], with: [], met: [], ...over,
  };
};

describe('runs of a route', () => {
  it('counts a full car once, by whoever\'s times were seen', () => {
    const [r, ...rest] = runsOf([trip({ with: ['sam'], timing: 'rough', minutes: 50, end: T + 20 * MIN }), trip({ subject: 'sam', with: ['alex'] })]);
    expect(rest).toEqual([]);
    expect(r).toMatchObject({ who: ['alex', 'sam'], moving: 20, kmh: 30 });
  });
  it('takes a stop on the way out of the time and the speed', () => {
    expect(runsOf([trip({ minutes: 50, stoppedMins: 30 })])[0]).toMatchObject({ moving: 20, kmh: 30 });
  });
  it('gives no speed to a journey whose times were worked out', () => expect(runsOf([trip({ timing: 'rough' })])[0].kmh).toBeNull());
});

describe('splitting them', () => {
  const runs = runsOf([trip(), trip({ start: T + DAY, minutes: 30 }), trip({ start: T + 7 * DAY, minutes: 24 }), trip({ start: T + 2 * DAY, with: ['sam'] }), trip({ start: T + 2 * DAY, subject: 'sam', with: ['alex'] })]);
  it('by who was on it, by name', () => {
    expect(splitRuns(runs, 'who', (s) => s.toUpperCase()).map((g) => [g.label, g.n])).toEqual([['ALEX alone', 3], ['ALEX, SAM', 1]]);
  });
  it('by weekday in the week\'s order, with the median and speed of each', () => {
    const g = splitRuns(runs, 'weekday');
    expect(g.map((x) => x.label)).toEqual(['Mondays', 'Tuesdays', 'Wednesdays']);
    expect(g[0]).toMatchObject({ n: 2, minutes: { median: 22 }, left: 480, stay: 60 });
  });
  it('by hour left, and by month', () => {
    expect(splitRuns(runs, 'leaving').map((g) => g.label)).toEqual(['08:00 to 08:59']);
    expect(splitRuns(runs, 'month').map((g) => g.label)).toEqual(['November 2026']);
  });
  it('knows a walk from a drive, and which is the usual', () => {
    const list = runsOf([trip({ how: 'walk' }), trip({ how: 'active', start: T + DAY }), trip({ start: T + 2 * DAY })]);
    expect(list.map((r) => wayOf(r.trip))).toEqual(['foot', 'foot', 'vehicle']);
    expect(usualWay(list)).toBe('foot');
  });
  it('claims a difference only past chance, on five a side', () => {
    const week = (n: number, hour: number, mins: number) => Array.from({ length: n }, (_, i) => trip({ start: T + i * DAY + hour * 60 * MIN, minutes: mins + (i % 2) }));
    expect(differenceIn(splitRuns(runsOf([...week(6, 0, 20), ...week(6, 2, 30)]), 'leaving'))).toEqual({ quick: '08:00 to 08:59', slow: '10:00 to 10:59', minutes: 10, n: [6, 6] });
    expect(differenceIn(splitRuns(runsOf([...week(4, 0, 20), ...week(4, 2, 30)]), 'leaving'))).toBeNull();
    expect(differenceIn(splitRuns(runsOf([...week(6, 0, 20), ...week(6, 2, 20)]), 'leaving'))).toBeNull();
  });
  it('asks more of a gap when it is the widest of many', () => {
    const at = (hour: number, base: number) => Array.from({ length: 6 }, (_, i) => trip({ start: T + i * DAY + hour * 60 * MIN, minutes: base + (i % 2) * 4 }));
    const two = [...at(0, 20), ...at(1, 23)], five = [...two, ...at(2, 21), ...at(3, 22), ...at(4, 21.5)];
    expect(differenceIn(splitRuns(runsOf(two), 'leaving'))).not.toBeNull();
    expect(differenceIn(splitRuns(runsOf(five), 'leaving'))).toBeNull();
  });
});

describe('progress', () => {
  it('covers ground from when they left, and never goes back', () => {
    const at = (lat: number, m: number): DayPoint => [-0.12, lat, (T + m * MIN) / 1000, 10, 1, 0];
    const p = progressOf([at(51.5, 0), at(51.51, 2), at(51.505, 4), at(51.505, 4)], T);
    expect(p.map((s) => s.m)).toEqual([0, 2, 4]);
    expect(p[1].km).toBeCloseTo(1.11, 1);
    expect(p[2].km).toBeGreaterThan(p[1].km);
    expect(p[1].kmh).toBeGreaterThan(30);
    expect(progressOf([], T)).toEqual([]);
  });
});

it('offers the routes made three times or more', () => {
  const list = [0, 1, 2].map((n) => trip({ start: T + n * DAY }));
  expect(commonRoutes([...list, trip({ to: 'shop', start: T + 5 * DAY }), trip({ loop: true, to: 'home' })])).toEqual([expect.objectContaining({ to: 'club', n: 3, minutes: 20 })]);
});
