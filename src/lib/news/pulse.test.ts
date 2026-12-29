import { describe, expect, it } from 'vitest';
import { dedupeStories } from './dedupe';
import { NOW, story } from './fixture';
import { minuteOf, pulses, readReadings, significance, speedOf, type Reading } from './pulse';

const ago = (min: number, score: number, comments = 0): Reading => [minuteOf(NOW) - min, score, comments];

describe('speed', () => {
  it('is what was gained between two readings, once there are two', () => {
    const s = story('1', { score: 200, commentCount: 40 });
    expect(speedOf(s, [ago(60, 100, 20)], NOW)).toEqual({ perHour: 120, measured: true, trend: 'steady' });
    expect(speedOf(s, [ago(60, 40, 0)], NOW).trend).toBe('rising');
    expect(speedOf(s, [ago(60, 195, 38)], NOW).trend).toBe('cooling');
  });
  it('is its total over its age until then, and says so', () => {
    expect(speedOf(story('1', { score: 200, commentCount: 40 }), [], NOW)).toEqual({ perHour: 120, measured: false, trend: null });
    expect(speedOf(story('1', { score: 200 }), [ago(5, 100)], NOW).measured).toBe(false);
  });
  it('never runs backwards, and does not make a minute-old story the fastest', () => {
    expect(speedOf(story('1', { score: 10 }), [ago(60, 90)], NOW).perHour).toBe(0);
    expect(speedOf(story('1', { score: 10, publishedAt: new Date(NOW - 60_000).toISOString() }), [], NOW).perHour).toBe(20);
  });
});

describe('pulses', () => {
  it('ranks a story within its own wire, so a small wire is not always last', () => {
    const p = pulses([
      story('1', { score: 900 }), story('2', { score: 100 }),
      story('a', { source: 'lobsters', score: 40 }), story('b', { source: 'lobsters', score: 4 }),
    ], {}, NOW);
    expect(p['lobsters:a'].popularity).toBe(1);
    expect(p['hacker-news:2'].popularity).toBe(0);
  });
  it('says nothing for a wire that counts nothing', () => {
    expect(pulses([story('x', { source: 'govuk' }), story('y', { source: 'govuk' })], {}, NOW)['govuk:x']).toMatchObject({ popularity: null, velocity: null, perHour: null });
  });
  it('does not see a jump when a second wire is merged in', () => {
    const [merged] = dedupeStories([story('1', { score: 100, commentCount: 50 }), story('a', { source: 'lobsters', score: 9, commentCount: 80, canonicalUrl: 'example.test/1' })]);
    expect(merged).toMatchObject({ commentCount: 130, own: { score: 100, commentCount: 50 } });
    const p = pulses([merged, story('2', { score: 5 })], { 'hacker-news:1': [ago(60, 90, 40)] }, NOW);
    expect(p['hacker-news:1'].perHour).toBe(20);
    expect(p['hacker-news:1'].line).toEqual([130, 150]);
  });
  it('reads what is in the column, whatever it is', () => {
    expect(readReadings(null)).toEqual([]);
    expect(readReadings([[2, 1, 1], 'x', [1, 1], [1, 5, 5]])).toEqual([[1, 5, 5], [2, 1, 1]]);
  });
  it('gives no weight to a story nobody counts', () => {
    expect(significance(undefined, 1)).toBe(0);
    expect(significance({ popularity: 1, velocity: 1, perHour: 9, measured: true, trend: null, line: [] }, 0)).toBe(0.9);
  });
});
