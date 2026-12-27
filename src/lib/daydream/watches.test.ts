import { describe, expect, it } from 'vitest';
import { guessKind, HOW_OFTEN, howOften } from './watches';

describe('how often a watch looks', () => {
  it('says the usual schedules in words', () => {
    expect(howOften('0 */6 * * *')).toBe('Every six hours');
    expect(howOften('*/30 * * * *')).toBe('Every 30 minutes');
    expect(howOften('15 * * * *')).toBe('Every hour');
    expect(howOften('30 7 * * *')).toBe('Every day at 07:30');
    expect(howOften('0 8,18 * * *')).toBe('Every day at 08:00 and 18:00');
    expect(howOften('0 9 * * 1-5')).toBe('Weekdays at 09:00');
    expect(howOften('0 8 * * 0')).toBe('Every Sunday at 08:00');
  });
  it('never shows cron, or guesses at one it cannot name', () => {
    for (const c of ['0 8 1 * *', '0 0-6 * * *', '0 8 * 3 *', 'nonsense', '']) expect(howOften(c)).toBe('On its own schedule');
    for (const h of HOW_OFTEN) if (h.cron) expect(howOften(h.cron)).not.toBe('On its own schedule');
  });
});

describe('which of the two the box starts on', () => {
  it('reads a link or a price as something to buy', () => {
    for (const t of ['https://www.example.com/p/kettle', 'this one www.example.com/kettle', 'a 55in TV under £600', 'gaming PC, £1,100 at most', 'a family week in the sun under £2,000 for four']) {
      expect(guessKind(t), t).toBe('buy');
    }
  });
  it('reads anything else, a rent included, as something to look out for', () => {
    for (const t of ['', 'the council posts the school term dates', 'a flat under £2,000 a month near the station', 'a room for £180/week', 'a flat at £1,500 pcm']) {
      expect(guessKind(t), t).toBe('other');
    }
  });
});
