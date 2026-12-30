import { describe, expect, it } from 'vitest';
import { cannotWait, ringsForDeadline, runsOutFirst, type Waiting } from './ring';

const base = { outcome: 'efficiency', subject: 'event:academic-mentoring-day', until: '2026-11-18', written: '2026-11-17', today: '2026-11-17' };

describe('what may make a sound', () => {
  it('rings for an event tomorrow and for money due the day after', () => {
    expect(ringsForDeadline(base)).toBe(true);
    expect(ringsForDeadline({ ...base, outcome: 'money_analysis', subject: null, until: '2026-11-19' })).toBe(true);
  });
  it('still rings on the last day, when an open note is chased', () => {
    expect(ringsForDeadline({ ...base, today: '2026-11-18' })).toBe(true);
  });
  it('is silent when the date is only the day it was written', () => {
    expect(ringsForDeadline({ ...base, until: '2026-11-17' })).toBe(false);
  });
  it('is silent beyond 48 hours, once past, and with no date', () => {
    expect(ringsForDeadline({ ...base, until: '2026-11-20' })).toBe(false);
    expect(ringsForDeadline({ ...base, today: '2026-11-19' })).toBe(false);
    expect(ringsForDeadline({ ...base, until: null })).toBe(false);
  });
  it('is silent for lights, walks and ideas', () => {
    expect(ringsForDeadline({ ...base, subject: 'device:study-lights' })).toBe(false);
    expect(ringsForDeadline({ ...base, subject: 'thing:walk' })).toBe(false);
    expect(ringsForDeadline({ ...base, outcome: 'build', subject: 'sender:github' })).toBe(false);
  });
});

describe('with an ambition on, what may not wait for Sunday', () => {
  // A Wednesday; the round-up is on the 21st.
  const quiet: Waiting = { today: '2026-11-18', roundUp: '2026-11-22', title: 'A thing', body: 'Invented.', outcome: 'suggest', subject: null, until: null, by: null, stake: null, stands: true, here: false };
  const cases: Array<[string, Partial<Waiting>, string | null]> = [
    ['nothing about it runs out', {}, null],
    ['a deadline code read, today', { by: '2026-11-18' }, 'date'],
    ['a deadline code read, before Sunday', { by: '2026-11-21' }, 'date'],
    ['a deadline that Sunday is in time for', { by: '2026-11-23' }, null],
    ['a price that runs out first', { outcome: 'money_analysis', until: '2026-11-20' }, 'date'],
    ['an event before Sunday', { subject: 'event:concert', until: '2026-11-19' }, 'date'],
    ['a date that is only the day it was written', { outcome: 'money_analysis', until: '2026-11-18' }, null],
    ['a date on nothing that costs him', { subject: 'thing:walk', until: '2026-11-19' }, null],
    ['an offer on a thing that ends first', { subject: 'thing:piano-stool', body: 'The offer ends on Friday.', until: '2026-11-20' }, 'date'],
    ['one that ends today', { subject: 'thing:piano-stool', body: 'The offer ends tonight.', until: '2026-11-18' }, 'date'],
    ['one that ends first, that nobody has checked', { subject: 'thing:piano-stool', body: 'The offer ends on Friday.', until: '2026-11-20', stands: false }, null],
    ['one that ends after Sunday', { subject: 'thing:piano-stool', body: 'The offer ends on Friday.', until: '2026-11-27' }, null],
    ['a battery', { subject: 'device:door', body: 'The battery is running out in the door sensor, which is offline.' }, null],
    ['money being lost', { outcome: 'money_analysis', body: 'You were charged twice for it.' }, 'money'],
    ['money being lost on the writer’s word alone', { outcome: 'money_analysis', body: 'You were charged twice for it.', stands: false }, null],
    ['money merely mentioned', { outcome: 'money_analysis', body: 'It came to less than last month.' }, null],
    ['something wrong that gets worse', { body: 'The tap in the yard is leaking.' }, 'harm'],
    ['safety', { stake: 'risk' }, 'harm'],
    ['harm nobody has checked', { body: 'The tap in the yard is leaking.', stands: false }, null],
    ['where he is standing', { here: true, stands: false }, 'here'],
    ['moving an ambition, however much', { title: 'This moves your piano playing on', body: 'A free lesson, any week.' }, null],
  ];
  it('finds the day in what a look read outside', () => {
    expect(runsOutFirst('The price is £45 until 20 November.', '2026-11-18', '2026-11-22')).toBe(true);
    expect(runsOutFirst('The price is £45 until 30 November.', '2026-11-18', '2026-11-22')).toBe(false);
    expect(runsOutFirst('It cost £45 on 18 November.', '2026-11-18', '2026-11-22')).toBe(false);
  });
  it.each(cases)('%s', (_what, over, why) => expect(cannotWait({ ...quiet, ...over })).toBe(why));
});
