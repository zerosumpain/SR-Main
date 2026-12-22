import { describe, expect, it } from 'vitest';
import type { HouseholdPresence } from '$lib/home/presence/household';
import { householdNowText, personLine } from './household-now';

const person = (over: Partial<HouseholdPresence>): HouseholdPresence => ({
  subject: 'a', isHome: true, placeLabel: null, distanceHomeKm: 0, batteryPct: 80, ageMins: 4, lastSeenAt: new Date(),
  today: { firstOutMins: null, minutesOut: 0, placesVisited: 0, fixes: 1 }, ...over,
});

describe('household_now', () => {
  it('says home, or out with the place and distance', () => {
    expect(personLine('Ann', person({}))).toBe('Ann: at home (last seen 4 minutes ago, phone 80%).');
    expect(personLine('Ann', person({ isHome: false, placeLabel: 'School', distanceHomeKm: 3.2 }))).toBe('Ann: out at School, 2.0 miles from home (last seen 4 minutes ago, phone 80%).');
  });

  it('gives nothing away about someone who is not sharing', () => {
    const line = personLine('Ann', person({ notSharing: true, isHome: false, placeLabel: 'School', distanceHomeKm: 3 }));
    expect(line).toBe('Ann: not sharing their location.');
  });

  it('does not pass an old fix off as now', () => {
    expect(personLine('Ann', person({ ageMins: 600 }))).toContain('not known now');
  });

  it('finds one person by first name and says when nobody matches', () => {
    const members = [person({ subject: 'a' }), person({ subject: 'b', isHome: false })];
    const names = new Map([['a', 'Ann Example'], ['b', 'Ben Example']]);
    expect(householdNowText(members, names, 'ann').split('\n')).toHaveLength(1);
    expect(householdNowText(members, names, '').split('\n')).toHaveLength(2);
    expect(householdNowText(members, names, 'Zed')).toContain('Nobody on the household list is called "Zed"');
  });
});
