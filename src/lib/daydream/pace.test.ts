import { describe, expect, it } from 'vitest';
import { LOOK_SECONDS, STOCK_PACE, STOPS, looksADay, pacesFor, paceWords, patienceMs, readPace, tooSoon } from './pace';
import { THINK_CADENCE_MS } from './think/questions';
import { partOf, pctWords, weigh } from './usage';

describe('the pace', () => {
  it('runs from once a day to every 30 seconds, faster to the right', () => {
    expect(paceWords(STOPS[0])).toBe('Once a day');
    expect(paceWords(STOPS[STOPS.length - 1])).toBe('Every 30 seconds');
    expect([...STOPS].sort((a, b) => b - a)).toEqual([...STOPS]);
  });
  it('says each stop as he would', () => {
    expect([60, 120, 1_800, 3_600, 14_400].map(paceWords)).toEqual(['Every minute', 'Every 2 minutes', 'Every 30 minutes', 'Every hour', 'Every 4 hours']);
  });
  it('changes nothing until he moves it', () => {
    expect(STOPS).toContain(STOCK_PACE);
    expect(pacesFor(STOCK_PACE)).toEqual({ mail: 1_800, joined: 3_600, question: THINK_CADENCE_MS / 1_000, wake: 2_700 });
    expect(patienceMs(STOCK_PACE)).toBe(50 * 60_000);
  });
  it('holds the costly looks back at the fast end, and none goes past a day', () => {
    expect(pacesFor(30)).toEqual({ mail: 30, joined: 300, question: 2_700, wake: 600 });
    expect(pacesFor(86_400)).toEqual({ mail: 86_400, joined: 86_400, question: 86_400, wake: 2_700 });
  });
  it('tries for the question more than once in every slot', () => {
    for (const s of STOPS) expect(pacesFor(s).question / pacesFor(s).wake).toBeGreaterThanOrEqual(4);
  });
  it('does not claim more looks than there is time for', () => {
    expect(looksADay(30)).toBe(Math.floor(57_600 / LOOK_SECONDS));
    expect(looksADay(3_600)).toBe(16);
    expect(looksADay(86_400)).toBe(1);
  });
  it('takes only a stop', () => {
    expect(readPace(30)).toBe(30);
    for (const bad of [0, 1, 31, -30, '30', null, undefined, NaN]) expect(readPace(bad)).toBeNull();
  });
});

describe('daydream’s part of the allowance', () => {
  it('is its part of what was spent, of the figure ChatGPT gives', () => {
    expect(partOf(40, 25, 100)).toBe(10);
    expect(partOf(40, 0, 0)).toBe(0);
    expect(partOf(40, 120, 100)).toBe(40);
  });
  it('weighs the cache light and writing heavy', () => {
    expect(weigh({ input: 1_000, cached: 800, output: 50 })).toBe(200 + 80 + 300);
    expect(weigh({ input: 10, cached: 20, output: 0 })).toBe(2);
  });
  it('never rounds something used down to nothing', () => {
    expect([0, 0.04, 0.44, 9.96, 12.4].map(pctWords)).toEqual(['0%', 'under 0.1%', '0.4%', '10%', '12%']);
  });
});

describe('with an ambition on', () => {
  it('runs the two quick looks half as often, and leaves its own question alone', () => {
    const slow = pacesFor(STOCK_PACE, true);
    expect(slow).toEqual({ ...pacesFor(STOCK_PACE), mail: 3_600, joined: 7_200 });
    expect(pacesFor(STOCK_PACE, false)).toEqual(pacesFor(STOCK_PACE));
    expect(paceWords(pacesFor(86_400, true).mail)).toBe('Every 2 days');
  });
  it('sits out the wake after a look, and takes the one after that', () => {
    const last = new Date('2026-12-30T10:00:00Z');
    expect(tooSoon(last, new Date('2026-12-30T10:30:00Z'), 1_800)).toBe(true);
    expect(tooSoon(last, new Date('2026-12-30T10:59:30Z'), 1_800)).toBe(false);
  });
});
