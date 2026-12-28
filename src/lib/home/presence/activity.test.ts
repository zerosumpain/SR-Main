import { describe, expect, it } from 'vitest';
import { ADULT_WEEK_MINS, CHILD_DAY_MINS, activityNotes, activityOf, differ } from './activity';
import type { LoggedDay } from './trip-log';

const TODAY = '2026-11-24';
const back = (n: number) => new Date(Date.parse(`${TODAY}T12:00:00Z`) - n * 86_400_000).toISOString().slice(0, 10);
const day = (n: number, over: Partial<LoggedDay> = {}): LoggedDay => ({ subject: 'alex', date: back(n), observed: 1000, active: 30, daylight: 20, walkKm: 2, vehicle: 40, vehicleKm: 20, out: 400, trips: 2, firstOut: 480, lastHome: 1000, ...over });
const days = (n: number, f: (i: number) => Partial<LoggedDay> = () => ({})) => Array.from({ length: n }, (_, i) => day(i + 1, f(i + 1)));

describe('activity the movement implies', () => {
  it('sets the last week against the four before, and leaves today out', () => {
    const a = activityOf('alex', [day(0, { active: 999 }), ...days(35, (i) => ({ active: i <= 7 ? 60 : 30 }))], TODAY, false)!;
    expect(a.week).toMatchObject({ days: 7, active: 60 });
    expect(a.before).toMatchObject({ days: 28, active: 30 });
    expect(activityNotes(a)[0]).toBe('More time on foot: 60 min a day, against 30 in the four weeks before.');
  });
  it('uses the guide for their age', () => {
    expect(activityOf('alex', days(35), TODAY, false)!.guide).toEqual({ minutes: ADULT_WEEK_MINS, seen: 210, share: 1.4 });
    expect(activityOf('alex', days(35), TODAY, true)!.guide).toEqual({ minutes: CHILD_DAY_MINS * 7, seen: 210, share: 0.5 });
  });
  it('does not read a day the phone barely saw as a day on the sofa', () => {
    expect(activityOf('alex', days(35, (i) => (i === 3 ? { observed: 60, active: 0 } : {})), TODAY, false)!.week).toMatchObject({ days: 6, active: 30 });
  });
  it('says nothing of a small change, or of too few days', () => {
    expect(activityNotes(activityOf('alex', days(35, (i) => ({ active: i <= 7 ? 33 : 30 })), TODAY, false)!)).toEqual([]);
    expect(activityNotes(activityOf('alex', days(9, (i) => ({ active: i <= 7 ? 90 : 30 })), TODAY, false)!)).toEqual([]);
  });
  it('is null for someone with no days', () => expect(activityOf('sam', days(35), TODAY, false)).toBeNull());
  it('calls two sets of days different only past chance, with five a side', () => {
    expect(differ([1, 2, 1, 2], [9, 8, 9, 8])).toBe(false);
    expect(differ([1, 2, 1, 2, 1], [9, 8, 9, 8, 9])).toBe(true);
    expect(differ([1, 9, 2, 8, 5], [2, 8, 3, 9, 4])).toBe(false);
  });
  it('ties a late night to the sleep that followed it', () => {
    const a = activityOf('alex', days(35, (i) => ({ lastHome: i % 3 === 0 ? 1350 : 1000, sleepHours: (i + 1) % 3 === 0 ? 6 + (i % 2) * 0.1 : 8 + (i % 2) * 0.1 })), TODAY, false)!;
    expect(a.links.find((l) => l.when === 'home after ten at night')).toMatchObject({ what: 'sleep' });
    const late = a.links.find((l) => l.when === 'home after ten at night')!;
    expect(late.with).toBeLessThan(late.without);
  });
});
