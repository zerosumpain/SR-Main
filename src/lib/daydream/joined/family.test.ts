import { describe, expect, it } from 'vitest';
import type { LoggedTrip } from '$lib/home/presence/trip-log';
import type { AheadDay, Expected } from '$lib/home/presence/week-ahead';
import { clashesIn } from './clash';
import { withLabel } from './context';
import { familyTraces, instant, type FamilyMoves } from './family';
import { linksIn } from './join';
import { calendarTrace, tripTrace, type Trace } from './traces';

/** A Tuesday. */
const TODAY = '2026-11-24';
const MIN = 60_000;
const places = {
  club: { name: 'The Sample Club', category: 'sport', lat: 51.5123, lon: -0.1234 }, museum: { name: 'Sample Museum', category: 'daysout', lat: 51.6, lon: -0.2 },
  clinic: { name: 'Sample Clinic', category: 'health', lat: 51.55, lon: -0.1 }, school: { name: 'Sample College', category: 'school', lat: 51.59, lon: -0.12 },
};
const went = (to: keyof typeof places, over: Partial<LoggedTrip> = {}): LoggedTrip => {
  const start = over.start ?? Date.parse('2026-11-21T10:00:00Z');
  return { id: `x-${to}-${over.subject ?? 'alex'}-${start}`, subject: 'alex', from: 'home', to, fromName: 'Home', toName: places[to].name, category: places[to].category as LoggedTrip['category'], start, end: start + 20 * MIN, date: new Date(start).toISOString().slice(0, 10), weekday: 5, leftMin: 600, minutes: 20, km: 9, how: 'vehicle', timing: 'seen', loop: false, reachKm: 9, via: [], stoppedMins: 0, activeMins: 0, daylightMins: 20, stay: 120, stayActiveMins: 0, stops: [], with: [], met: [], ...over };
};
const usual = (over: Partial<Expected> = {}): Expected => ({ subject: 'alex', what: 'kind:sport', places: [{ placeId: 'club', share: 0.9 }], category: 'sport', date: '2026-11-26', chance: 0.7, went: 9, of: 11, arrive: 1080, arriveFrom: 1070, arriveTo: 1090, leave: 1140, with: ['john'], ...over });
const dayOf = (expected: Expected[], over: Partial<AheadDay> = {}): AheadDay => ({ date: '2026-11-26', weekday: 3, off: null, away: null, expected, house: [], out: {}, empty: [], full: [], ...over });
const moves = (trips: LoggedTrip[], ahead: AheadDay[] = []): FamilyMoves => ({ trips, ahead, names: { alex: 'Alex', sam: 'Sam', john: 'John' }, places, owner: 'john' });

describe('what they did', () => {
  it('is one trace for an outing, however many went, to about a kilometre', () => {
    const [t, ...rest] = familyTraces(moves([went('museum'), went('museum', { subject: 'sam', start: Date.parse('2026-11-21T10:01:00Z') })]), TODAY);
    expect(rest).toEqual([]);
    expect(t).toMatchObject({ stream: 'family', title: 'Alex and Sam at Sample Museum', who: ['alex', 'sam'], quiet: true, at: { lat: 51.6, lon: -0.2 } });
    expect(t.text).toContain('it happened');
  });
  it('says the day it ended when somebody stayed the night, and leaves a shop out', () => {
    const [t] = familyTraces(moves([went('museum', { start: Date.parse('2026-11-21T18:00:00Z'), stay: 900 })]), TODAY);
    expect(t.text).toContain('from 18:20 to 09:20 on 2026-11-22');
    expect(familyTraces(moves([went('museum', { category: 'shops' })]), TODAY)).toEqual([]);
  });
  it('leaves out school, a routine, his own alone, and anybody else at a clinic', () => {
    expect(familyTraces(moves([went('school')]), TODAY)).toEqual([]);
    expect(familyTraces(moves([went('museum', { subject: 'john' })]), TODAY)).toEqual([]);
    expect(familyTraces(moves([went('clinic')]), TODAY)).toEqual([]);
    expect(familyTraces(moves([0, 7, 14, 21, 28].map((n) => went('club', { start: Date.parse('2026-11-21T10:00:00Z') - n * 86_400_000 }))), TODAY)).toEqual([]);
  });
});

describe('what they usually do', () => {
  const [habit] = familyTraces(moves([], [dayOf([usual()])]), TODAY);
  it('says it is predicted, and has whoever takes them in it', () => {
    expect(habit).toMatchObject({ who: ['alex', 'john'], habit: 0.7, day: '2026-11-26', hours: { from: '2026-11-26T18:00:00.000Z', to: '2026-11-26T19:00:00.000Z' }, at: { lat: 51.51, lon: -0.12 } });
    expect(habit.text).toMatch(/^PREDICTED, and not in any diary/);
    expect(habit.text).toContain('9 of the last 11');
  });
  it('is only a strong one, somewhere somebody has to be, on a day they are here', () => {
    const none = (e: Expected, over: Partial<AheadDay> = {}) => expect(familyTraces(moves([], [dayOf([e], over)]), TODAY)).toEqual([]);
    none(usual({ chance: 0.4 }));
    none(usual({ went: 3 }));
    none(usual({ what: 'kind:shops', category: 'shops' }));
    none(usual({ what: 'kind:health', category: 'health' }));
    none(usual(), { away: 'A week by the sea' });
  });
  it('clashes with the diary softly, and never with another habit', () => {
    const dinner = { ...calendarTrace({ title: 'Work dinner', start: '2026-11-26T18:30:00Z', end: '2026-11-26T21:00:00Z', location: null })!, who: ['john'] };
    const [c, ...rest] = clashesIn([habit, dinner], TODAY);
    expect(rest).toEqual([]);
    expect(c).toMatchObject({ how: 'overlap', odds: 'likely' });
    expect(c.say).toContain('one is only what usually happens');
    expect(linksIn([habit, dinner], TODAY)[0].ties).toEqual(['implied']);
    expect(clashesIn([habit, { ...habit, ref: 'family:other', title: 'Another' }], TODAY)).toEqual([]);
  });
  it('is not a clash with a holiday they are all on, or with somebody else\'s evening', () => {
    const away = tripTrace({ id: 't', title: 'Lisbon', destination: 'Lisbon, Portugal', startDate: '2026-11-25', endDate: '2026-11-28', status: 'planned' });
    expect(clashesIn([habit, away], TODAY)).toEqual([]);
    const other = { ...calendarTrace({ title: 'Choir', start: '2026-11-26T18:00:00Z', end: '2026-11-26T19:00:00Z', location: null })!, who: ['sam'] };
    expect(clashesIn([habit, other], TODAY)).toEqual([]);
  });
  it('never goes with a thing because they share a word', () => {
    const note: Trace = { ...calendarTrace({ title: 'The Sample Club newsletter', start: '2026-12-10', end: null, location: null })!, names: ['The Sample Club'] };
    expect(linksIn([habit, note], TODAY)).toEqual([]);
  });
  it('is not for a model to label, and keeps whose it is', () => {
    expect(withLabel(habit, null, [], 'john')).toMatchObject({ who: ['alex', 'john'], labelled: true });
  });
  it('puts a London clock on the right instant, summer and winter', () => {
    expect(instant('2026-11-26', 1080)).toBe('2026-11-26T18:00:00.000Z');
    expect(instant('2026-07-02', 1080)).toBe('2026-07-02T17:00:00.000Z');
    expect(instant('2026-07-02', 30)).toBe('2026-07-01T23:30:00.000Z');
  });
});
