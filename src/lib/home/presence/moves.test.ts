import { describe, expect, it } from 'vitest';
import type { InsightFix, InsightPlace } from './fixes';
import { movesFrom, tripsOfMoves } from './moves';

const MIN = 60_000;
const places: InsightPlace[] = [
  { id: 'home', label: 'Home', kind: 'home', lat: 51.5, lon: -0.12, radiusM: 100 },
  { id: 'school', label: 'Sample College', kind: 'school', lat: 51.59, lon: -0.12, radiusM: 100 },
];
const T0 = Date.parse('2026-11-10T07:00:00Z');
const NOW = new Date('2026-11-11T12:00:00Z');
const fix = (m: number, lat: number, moving = false): InsightFix =>
  ({ subject: 'alex', ts: new Date(T0 + m * MIN), lat, lon: -0.12, accuracyM: 10, readingAgeS: 0, isHome: lat === 51.5, speedKmh: moving ? 33 : 0, mode: moving ? 'vehicle' : 'still' });
const stay = (from: number, to: number, lat: number, every = 2) => Array.from({ length: Math.floor((to - from) / every) + 1 }, (_, i) => fix(from + i * every, lat));
const drive = (from: number, mins = 18, step = 2) => Array.from({ length: Math.floor(mins / step) - 1 }, (_, i) => fix(from + (i + 1) * step, 51.5 + (0.09 * (i + 1) * step) / mins, true));

describe('journeys read off the stays', () => {
  it('finds one between two places, with when it left and arrived', () => {
    const [m, ...rest] = movesFrom([...stay(0, 30, 51.5), ...drive(30), ...stay(48, 90, 51.59)], places, NOW);
    expect(rest).toEqual([]);
    expect(m).toMatchObject({ from: 'home', to: 'school', how: 'vehicle', loop: false });
    expect(Math.abs(m.start - (T0 + 30 * MIN))).toBeLessThanOrEqual(5 * MIN);
    expect(Math.abs(m.end - (T0 + 48 * MIN))).toBeLessThanOrEqual(5 * MIN);
  });
  it('still finds it when the phone only spoke every quarter of an hour', () => {
    const rows = [...stay(0, 30, 51.5), fix(45, 51.56, true), ...stay(60, 90, 51.59)];
    expect(movesFrom(rows, places, NOW).map((m) => `${m.from}>${m.to}`)).toEqual(['home>school']);
  });
  it('does not turn most of a day of silence into a journey', () => {
    expect(movesFrom([...stay(0, 30, 51.5), ...stay(30 + 23 * 60, 60 + 23 * 60, 51.59)], places, NOW)).toEqual([]);
  });
  it('makes nothing of one stray reading', () => {
    expect(movesFrom([...stay(0, 30, 51.5), fix(32, 51.59), ...stay(34, 90, 51.5)], places, NOW).filter((m) => !m.loop)).toEqual([]);
  });
  it('gives the forecast nothing it should not learn a time from', () => {
    const rows = [...stay(0, 30, 51.5), ...stay(150, 200, 51.59)];
    expect(tripsOfMoves(movesFrom(rows, places, NOW))).toEqual([]);
  });
});
