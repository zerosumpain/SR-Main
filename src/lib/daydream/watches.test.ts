import { describe, expect, it } from 'vitest';
import { HOW_OFTEN, howOften } from './watches';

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
