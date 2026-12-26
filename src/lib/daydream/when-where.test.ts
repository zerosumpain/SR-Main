import { describe, expect, it } from 'vitest';
import { lineOf, seenFromHome } from './when-where';

const TODAY = '2026-12-26';
describe('in time', () => {
  it('marks what lasts, what is named and when it came, and where two are on at once', () => {
    const l = lineOf([
      { stream: 'Trip', title: 'Cabin', on: '2027-01-10', days: ['2027-01-10', '2027-01-14'], span: { from: '2027-01-10', to: '2027-01-14' } },
      { stream: 'Email', title: 'Exam', on: '2026-12-20', days: ['2027-01-12'] },
    ], TODAY)!;
    expect(l.rows.map((r) => r.marks.map((m) => m.kind))).toEqual([['span'], ['came', 'day']]);
    expect(l.meets).toHaveLength(1);
    expect(l.today).toBeGreaterThan(0);
    for (const m of l.rows.flatMap((r) => r.marks)) expect(m.a >= 0 && m.b <= 1 && m.a < m.b).toBe(true);
    expect(l.ticks.length).toBeGreaterThan(1);
  });
  it('one day is drawn in hours', () => {
    const l = lineOf([
      { stream: 'Calendar', title: 'A', on: '2027-01-12', days: ['2027-01-12'], hours: { from: '2027-01-12T09:00:00.000Z', to: '2027-01-12T11:00:00.000Z' } },
      { stream: 'Calendar', title: 'B', on: '2027-01-12', days: ['2027-01-12'], hours: { from: '2027-01-12T10:00:00.000Z', to: '2027-01-12T12:00:00.000Z' } },
    ], TODAY)!;
    expect(l.meets).toHaveLength(1);
    expect(l.ticks.every((t) => /^\d\d:\d\d$/.test(t.say))).toBe(true);
  });
  it('nothing dated is no line, and a year ago still fits on one', () => {
    expect(lineOf([{ stream: 'Email', title: 'x' }], TODAY)).toBeNull();
    const l = lineOf([{ stream: 'Email', title: 'x', on: '2026-01-05', days: [] }, { stream: 'Email', title: 'y', on: '2026-12-22', days: ['2027-01-20', '2040-01-01'] }], TODAY)!;
    expect(l.ticks.length).toBeLessThan(9);
    expect(l.rows[1].marks).toHaveLength(2);
  });
});
describe('in place', () => {
  it('is seen from home, nearer things nearer, and says how far apart', () => {
    const s = seenFromHome([
      { stream: 'Calendar', title: 'a', at: { name: 'North', km: 40, deg: 0 } },
      { stream: 'Calendar', title: 'b', at: { name: 'South', km: 300, deg: 180 } },
      { stream: 'Calendar', title: 'c' },
    ])!;
    expect(s.dots[0].y).toBeLessThan(0);
    expect(s.dots[1].y).toBeGreaterThan(Math.abs(s.dots[0].y));
    expect(s.dots[1].y).toBeLessThanOrEqual(1);
    expect(s.apart).toMatchObject({ km: 340 });
    expect(seenFromHome([{ stream: 'Email', title: 'x' }])).toBeNull();
  });
});
