import { describe, expect, it } from 'vitest';
import { inHours, isLookName, nextAfterEdit, openBars, readHours } from './schedule';

const row = (over = {}) => ({ activeHoursStart: '07:00', activeHoursEnd: '23:00', activeHoursTz: 'Europe/London', cadenceSeconds: 86_400, lastRunAt: null as Date | null, ...over });

describe('moving a look', () => {
  it('does not run a nightly one twice because its hours now include this minute', () => {
    const last = new Date('2026-12-27T03:00:00Z');
    expect(nextAfterEdit(row({ activeHoursStart: '02:00', lastRunAt: last }), new Date('2026-12-27T12:00:00Z')).toISOString()).toBe('2026-12-28T03:00:00.000Z');
  });
  it('waits for the hours to open, and goes at once when it is owed one inside them', () => {
    expect(nextAfterEdit(row(), new Date('2026-12-27T23:30:00Z')).toISOString()).toBe('2026-12-28T07:00:00.000Z');
    expect(nextAfterEdit(row({ cadenceSeconds: 60, lastRunAt: new Date('2026-12-27T09:00:00Z') }), new Date('2026-12-27T12:00:00Z')).toISOString()).toBe('2026-12-27T12:00:00.000Z');
  });
  it('says when it will really go, not when it was put down for', () => {
    expect(inHours(row(), new Date('2026-12-28T00:26:00Z')).toISOString()).toBe('2026-12-28T07:00:00.000Z');
    expect(inHours(row(), new Date('2026-12-28T09:26:00Z')).toISOString()).toBe('2026-12-28T09:26:00.000Z');
  });
  it('takes real hours and known looks only', () => {
    expect(readHours('06:30', '22:00')).toEqual({ start: '06:30', end: '22:00' });
    expect(readHours('07:00', '07:00')).toMatch(/different/);
    expect(readHours('7', undefined)).toMatch(/time/);
    expect([isLookName('daydream-mail'), isLookName('household-live')]).toEqual([true, false]);
  });
  it('draws hours that run past midnight as two bars', () => {
    expect(openBars('06:00', '18:00')).toEqual([{ from: 0.25, to: 0.75 }]);
    expect(openBars('18:00', '06:00')).toEqual([{ from: 0, to: 0.25 }, { from: 0.75, to: 1 }]);
    expect(openBars(null, null)).toEqual([{ from: 0, to: 1 }]);
  });
});
