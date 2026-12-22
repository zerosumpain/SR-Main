import { describe, expect, it } from 'vitest';
import type { NewsStory } from '$lib/news/types';
import { boardLine, boardNotice, figureOf, flapTime, heatOf, measureOf, PHONE, pickBoard, WIDE } from './board';

const story = (n: number, score: number, heat = 0) => ({ key: `s${n}`, title: `Story ${n}`, score, heat }) as NewsStory;
const eight = [1, 90, 3, 80, 2, 70, 60, 50].map((c, i) => story(i, c));
const keys = (s: NewsStory[]) => s.map((x) => x.key).join(' ');

describe('which five go up', () => {
  it('is the five with the most points when the desk is only in time order, and loses nobody', () => {
    const { top, rest } = pickBoard(eight, 'top', 'time');
    expect(keys(top)).toBe('s1 s3 s5 s6 s7');
    expect(keys(rest)).toBe('s0 s2 s4');
  });
  it('goes by heat where nothing has votes', () => {
    const { top } = pickBoard([0.1, 0.9, 0.3, 0.8, 0.2, 0.7].map((h, i) => story(i, 0, h)), 'top', 'time');
    expect(keys(top)).toBe('s1 s3 s5 s2 s4');
  });
  it('is the first five wherever the order already means something', () => {
    for (const [view, sort] of [['new', 'time'], ['favourites', 'time'], ['for-you', 'time'], ['top', 'heat'], ['best', 'points']] as const) {
      expect(keys(pickBoard(eight, view, sort).top)).toBe('s0 s1 s2 s3 s4');
    }
  });
  it('copes with fewer than five', () => {
    expect(pickBoard(eight.slice(0, 2), 'top', 'time').rest).toEqual([]);
    expect(pickBoard([], 'top', 'time').top).toEqual([]);
  });
});

describe('the figure on a line', () => {
  it('is what the desk is ordered by, and points when that is time', () => {
    expect((['time', 'points', 'heat'] as const).map(measureOf)).toEqual(['points', 'points', 'heat']);
    expect(figureOf({ score: 641, heat: 0.9234 }, 'points')).toBe(641);
    expect(figureOf({ score: 641, heat: 0.9234 }, 'heat')).toBe(92);
  });
  it('reads heat out of a hundred, never over', () => {
    expect([0, 0.004, 1, 1.2, -1].map((heat) => heatOf({ heat }))).toEqual([0, 0, 100, 100, 0]);
  });
});

describe('a line of flaps', () => {
  const titles = ['Short', 'x'.repeat(200), 'word '.repeat(60), '“Quoted” — café 🙃 №5', '', '🙃'];
  it('is always the same size, whatever the story', () => {
    for (const small of [true, false]) for (const title of titles) for (const figure of [0, 7, 1059, 123_456, 2_300_000]) {
      const { cols, rows } = small ? PHONE : WIDE;
      for (const line of [boardLine({ title, time: '14:32', code: 'HN', figure }, small), boardLine(null, small), boardNotice(title, small)]) {
        expect(line.rows).toHaveLength(rows);
        expect(line.rows.map((r) => [...r].length)).toEqual(Array(rows).fill(cols));
      }
    }
  });
  it('puts time, source, headline and figure in their own places', () => {
    const wide = boardLine({ title: 'A new kind of kettle', time: '14:32', code: 'ARS', figure: 1059 }, false);
    expect(wide.rows[0]).toMatch(/^14:32 ARS A NEW KIND OF KETTLE +1,059$/);
    expect(wide.cut).toBe(false);
    const phone = boardLine({ title: 'A new kind of kettle', time: 'MON  ', code: 'L', figure: 3 }, true);
    expect(phone.rows[0]).toMatch(/^MON {3}L +3$/);
    expect(phone.rows[1].trim()).toBe('A NEW KIND OF KETTLE');
    expect(boardLine({ title: 'word '.repeat(60), time: '14:32', code: 'HN', figure: 0 }, false).cut).toBe(true);
  });
});

describe('the time on a line', () => {
  const now = '2026-12-22T20:00:00Z';
  it('is a clock today, a day this week, and a date otherwise', () => {
    expect(flapTime('2026-12-22T14:32:00Z', now)).toBe('14:32');
    expect(flapTime('2026-12-21T14:32:00Z', now)).toBe('MON  ');
    expect(flapTime('2026-12-01T14:32:00Z', now)).toBe('01DEC');
    // ONS lists releases that have not come out yet.
    expect(flapTime('2026-12-24T09:30:00Z', now)).toBe('24DEC');
    expect(flapTime('not a date', now)).toBe('     ');
  });
  it('is London time, in summer too, and midnight is 00', () => {
    expect(flapTime('2026-07-01T23:05:00Z', '2026-07-02T08:00:00Z')).toBe('00:05');
  });
});
