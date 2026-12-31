import { describe, expect, it } from 'vitest';
import { SERIES_KEYS } from '$lib/owner-data/health.server';
import { EXTRA_METRICS } from '$lib/daydream/think/extra-series.server';
import { MOST_A_MONTH, lowerIsBetter, reached, soonest, trendWords, type Day } from './measure';

const today = '2026-12-23';
/** `n` days ending yesterday, with a made-up value for each. */
const record = (n: number, value: (i: number) => number): Day[] =>
  Array.from({ length: n }, (_, i) => ({ day: new Date(Date.parse(`${today}T00:00:00Z`) - (n - i) * 86_400_000).toISOString().slice(0, 10), value: value(i) }));
/** The same noise every run. */
const noise = (i: number) => ((Math.sin(i * 12.9898) * 43758.5453) % 1) * 20;
const to = (target: number) => ({ series: 'steps', target, lower: false, today });

describe('soonest', () => {
  it('says nothing from a noisy record that goes nowhere', () => {
    expect(soonest(record(365, (i) => 100 + noise(i)), to(200))).toBeNull();
  });

  it('says nothing from a flat record', () => {
    expect(soonest(record(365, () => 100), to(200))).toBeNull();
  });

  it('says nothing from a short record, however steep', () => {
    expect(soonest(record(40, (i) => 100 + i * 50), to(10_000))).toBeNull();
  });

  it('gives a range from the best pace he has held', () => {
    // Up 10 a day, to about 3100: 3100 more is about 310 days at that pace.
    const out = soonest(record(210, (i) => 1000 + i * 10), to(6100))!;
    expect(out.by > '2027-09-01' && out.by < '2027-12-01').toBe(true);
    expect(out.why).toMatch(/^At the pace of your best eight weeks, about 300 a month: between .+ and .+2028.*half that pace\.$/);
  });

  it('never assumes more a month than the series can bear', () => {
    const out = soonest(record(210, (i) => 1000 + i * 200), to(58_000))!;
    expect(out.why).toContain(`no more than ${MOST_A_MONTH.steps} a month`);
  });

  it('says nothing when he is there already', () => {
    expect(soonest(record(210, (i) => 1000 + i * 10), to(500))).toBeNull();
  });
});

describe('the rest of the figures', () => {
  it('has a cap for every series the site can read', () => {
    for (const key of [...SERIES_KEYS, ...EXTRA_METRICS]) expect(MOST_A_MONTH[key], key).toBeGreaterThan(0);
  });

  it('knows which way is better, and when it is reached', () => {
    expect([lowerIsBetter('rhr'), lowerIsBetter('steps'), lowerIsBetter('strain', 5, 10)]).toEqual([true, false, true]);
    expect([reached(50, 55, true), reached(50, 55, false)]).toEqual([true, false]);
  });

  it('says when a movement is lost in the noise', () => {
    expect(trendWords(record(120, (i) => 100 + noise(i)), today)).toContain('No clear change over the last 90 days');
    expect(trendWords(record(120, (i) => 100 + i), today)).toContain('Up about 30 a month over the last 30 days');
    expect(trendWords(record(3, () => 1), today)).toContain('Too few readings');
  });
});
