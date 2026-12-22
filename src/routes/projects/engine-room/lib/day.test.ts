import { describe, expect, it } from 'vitest';
import { asleepAt, londonMinute, slotsDone, slotsIn } from './day';

const HOURS = { start: 7, end: 23 };

describe('the day it thinks in', () => {
  it('fits a last question that starts before it shuts', () => {
    expect(slotsIn(45, HOURS)).toBe(22);
    expect(slotsIn(60, HOURS)).toBe(16);
  });
  it('counts a slot from the minute it begins, and never more than there are', () => {
    expect(slotsDone(6 * 60 + 59, 45, HOURS)).toBe(0);
    expect(slotsDone(7 * 60, 45, HOURS)).toBe(1);
    expect(slotsDone(7 * 60 + 45, 45, HOURS)).toBe(2);
    expect(slotsDone(23 * 60 + 59, 45, HOURS)).toBe(22);
  });
  it('is asleep outside its hours', () => {
    expect([6 * 60, 7 * 60, 22 * 60 + 59, 23 * 60].map((m) => asleepAt(m, HOURS))).toEqual([true, false, false, true]);
  });
  it('reads the clock where I live, summer and winter', () => {
    expect(londonMinute(new Date('2026-12-22T00:05:00Z'))).toBe(5);
    expect(londonMinute(new Date('2026-07-01T23:30:00Z'))).toBe(30);
  });
});
