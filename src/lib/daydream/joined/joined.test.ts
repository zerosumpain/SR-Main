import { datesInWords, streamsInWords } from './shape';
import { describe, expect, it } from 'vitest';
import type { BacklogItem } from '../mail-room';
import { calendarTrace, chatTrace, fileTrace, mailTrace, placeTrace, tripTrace, type Trace } from './traces';
import { findTraces, gapDays, groupKey, groupsIn, linksIn } from './join';
import { PROMISE_MIN, barFor, madeUp, nextDay, promise, readWorth, rings, worthOf } from './worth';
import { BAR } from '../scoring';

const TODAY = '2026-12-25';
const mail = (id: string, over: Omit<Partial<BacklogItem>, 'facts'> & { facts?: Partial<NonNullable<BacklogItem['facts']>> }): Trace =>
  mailTrace({
    id, source: 'gmail', refId: `gmail:${id}`, accountEmail: 'me@example.test', observedAt: '2026-12-22T09:00:00Z', kind: 'notification', title: 'An email', senderDomain: 'example.test',
    category: 'other', needsAction: false, actionBy: null, model: 'm', consideration: null, ...over,
    facts: { summary: 'Something', category: 'other', parties: [], amounts: [], dates: [], asks: [], documents: [], action: null, change: null, ...over.facts } as BacklogItem['facts'],
  })!;
const trip = tripTrace({ id: 't1', title: 'Lisbon in January', destination: 'Lisbon, Portugal', startDate: '2027-01-12', endDate: '2027-01-15', status: 'planned' });
const paper = (id: string, over: Partial<Parameters<typeof fileTrace>[0]>) => fileTrace({ fileId: id, name: 'paper.pdf', docType: 'letter', summary: 'A letter', dates: [], amounts: [], keyFacts: [], action: null, at: '2026-12-01T09:00:00Z', ...over });

describe('traces', () => {
  it('leaves marketing out, and email with no facts', () => {
    expect(mailTrace({ kind: 'bulk', facts: null } as BacklogItem)).toBeNull();
  });
  it('reads an all-day diary entry as ending the day before its end', () => {
    expect(calendarTrace({ title: 'Half term', start: '2027-02-15', end: '2027-02-20', location: null })).toMatchObject({ day: '2027-02-15', span: { from: '2027-02-15', to: '2027-02-19' } });
    expect(calendarTrace({ title: 'Swimming', start: '2027-02-15', end: '2027-02-16', location: null })?.span).toBeUndefined();
  });
  it('gives the same thing the same ref each time', () => {
    const e = { title: 'Parents’ evening', start: '2027-01-13T17:30:00Z', end: null, location: 'The school' };
    expect(calendarTrace(e)!.ref).toBe(calendarTrace({ ...e })!.ref);
  });
  it('has no place without a visit', () => expect(placeTrace({ id: 'p', label: 'The gym', kind: 'gym', days: [] })).toBeNull());
});

describe('what goes with what', () => {
  it('ties an email to a paper by the reference they both carry', () => {
    const e = mail('m1', { title: 'Your renewal', facts: { summary: 'Policy HX4471902 renews', parties: [{ name: 'Halden Insurance', role: 'insurer' }] } });
    const f = paper('f1', { summary: 'Policy schedule HX4471902 for the house' });
    const [l] = linksIn([e, f, trip], TODAY);
    expect(l.why).toContain('both carry HX4471902');
    expect([l.a, l.b]).toEqual(['email:m1', 'file:f1']);
  });
  it('finds an appointment inside a trip though they share no word', () => {
    const dentist = calendarTrace({ title: 'Boiler service', start: '2027-01-13T09:00:00Z', end: null, location: null })!;
    const links = linksIn([trip, dentist], TODAY);
    expect(links).toHaveLength(1);
    expect(links[0].why[0]).toBe('2027-01-13 falls inside “Lisbon in January”');
  });
  it('says nothing of a trip that is over', () => {
    const past = tripTrace({ id: 't0', title: 'York', destination: 'York', startDate: '2026-11-01', endDate: '2026-11-03', status: 'done' });
    expect(linksIn([past, calendarTrace({ title: 'Boiler service', start: '2026-11-02', end: null, location: null })!], TODAY)).toEqual([]);
  });
  it('never links two of the same stream', () => {
    const f = { summary: 'Order AB12345', parties: [{ name: 'Halden', role: 'shop' }] };
    expect(linksIn([mail('a', { facts: f }), mail('b', { facts: f })], TODAY)).toEqual([]);
  });
  it('does not take one shared ordinary word, or a sum months apart, for a link', () => {
    const e = mail('m', { title: 'Garden furniture sale', observedAt: '2026-06-01T09:00:00Z', facts: { summary: 'x', amounts: [{ label: 'total', minor: 24000, currency: 'GBP' }] } });
    const f = paper('f', { name: 'garden plan.pdf', amounts: [{ label: 'total', value: 240, currency: 'GBP' }] });
    expect(linksIn([e, f], TODAY)).toEqual([]);
  });
  it('drops a name that is everywhere on both sides', () => {
    const bank = [{ name: 'Northgate Bank', role: 'bank' }];
    const many = Array.from({ length: 8 }, (_, i) => mail(`m${i}`, { title: `Statement ${i}`, facts: { summary: 'x', parties: bank } }));
    const papers = Array.from({ length: 8 }, (_, i) => paper(`f${i}`, { name: `s${i}.pdf`, keyFacts: [{ label: 'Company', value: 'Northgate Bank' }] }));
    expect(linksIn([...many, ...papers], TODAY)).toEqual([]);
  });
  it('measures from the nearest of their days, and nothing inside a span', () => {
    expect(gapDays(trip, calendarTrace({ title: 'x y z', start: '2027-01-14', end: null, location: null })!)).toBe(0);
    expect(gapDays(trip, calendarTrace({ title: 'x y z', start: '2027-01-20', end: null, location: null })!)).toBe(5);
  });
  it('gathers what is linked into one group of at least two streams, five at most', () => {
    const flight = mail('fl', { title: 'Lisbon flight', category: 'travel', facts: { summary: 'Flight to Lisbon', category: 'travel', parties: [{ name: 'Lisbon', role: 'destination' }], dates: [{ label: 'Departure', date: '2027-01-12', kind: 'event' }] } });
    const passport = paper('pp', { name: 'passport lisbon.pdf', summary: 'Passport', keyFacts: [{ label: 'Destination', value: 'Lisbon' }] });
    const chat = chatTrace({ id: 'c', title: 'Lisbon restaurants', opening: 'Where should we eat in Lisbon', at: '2026-12-23T10:00:00Z' });
    const traces = [trip, flight, passport, chat];
    const groups = groupsIn(traces, linksIn(traces, TODAY));
    expect(groups).toHaveLength(1);
    expect(new Set(groups[0].traces.map((t) => t.stream)).size).toBeGreaterThanOrEqual(3);
    expect(groups[0].key).toBe(groupKey(groups[0].traces.map((t) => t.ref).reverse()));
  });
});

describe('what it is worth', () => {
  const group = (traces: Trace[], strength = 9) => ({ key: 'k', traces, strength, why: [] });
  it('promises little when it is all in the past', () => {
    const old = group([mail('o', { observedAt: '2026-05-01T09:00:00Z' }), paper('o', { at: '2026-05-02T09:00:00Z' })]);
    expect(promise(old, TODAY)).toBeLessThan(PROMISE_MIN);
  });
  it('promises more for a clash soon with money and an ask in it', () => {
    const e = mail('x', { needsAction: true, actionBy: '2026-12-29', facts: { summary: 'Pay', amounts: [{ label: 'due', minor: 61000, currency: 'GBP' }], dates: [{ label: 'Due', date: '2026-12-29', kind: 'due' }] } });
    expect(promise(group([e, trip]), TODAY)).toBeGreaterThan(70);
    expect(nextDay(group([e, trip]), TODAY)).toBe('2026-12-29');
  });
  it('takes only a whole answer about worth', () => {
    const why = 'You would pay for a car park you have already paid for.';
    expect(readWorth({ stake: 'money', score: 4, why })).toEqual({ stake: 'money', score: 4, why });
    for (const bad of [null, {}, { stake: 'fun', score: 4, why }, { stake: 'money', score: 9, why }, { stake: 'money', score: 4, why: 'Yes.' }, { stake: 'money', score: 4, why: 'x'.repeat(200) }]) expect(readWorth(bad)).toBeNull();
  });
  it('catches a figure that is on no card', () => {
    expect(madeUp('You would lose £240 on the 12th', 'the fare was £240')).toEqual(['12']);
    // The card's own figure and its own day, said the way a person says them.
    expect(madeUp('After 3 February 2027 the £412 is gone', 'Total £412.00 · free to cancel until 2027-02-03')).toEqual([]);
    expect(madeUp('After 4 February', 'until 2027-02-03')).toEqual(['4']);
  });
  it('never shows a shrug however much is at stake, and shows a 4 with little behind it', () => {
    const why = 'x'.repeat(20);
    expect(worthOf({ stake: 'plans', score: 2, why }, 100)).toBeLessThan(BAR);
    expect(worthOf({ stake: 'plans', score: 4, why }, PROMISE_MIN)).toBeGreaterThanOrEqual(BAR);
  });
  it('moves the bar for the stake he judged, and no other, within limits', () => {
    const votes = { plans: { yes: 0, no: 3 }, money: { yes: 2, no: 0 } };
    expect(barFor('plans', votes)).toBe(72);
    expect(barFor('money', votes)).toBe(54);
    expect(barFor('people', votes)).toBe(BAR);
    expect(barFor('plans', { plans: { yes: 0, no: 50 } })).toBe(80);
    expect(barFor('plans', { plans: { yes: 50, no: 0 } })).toBe(48);
  });
  it('stops him only for the best, and only when the day is close', () => {
    expect(rings(90, '2026-12-28', TODAY)).toBe(true);
    expect(rings(90, '2027-02-01', TODAY)).toBe(false);
    expect(rings(70, '2026-12-28', TODAY)).toBe(false);
  });
});

describe('searching', () => {
  it('wants every word, and puts a title first', () => {
    const chat = chatTrace({ id: 'c', title: 'Where to eat', opening: 'somewhere in Lisbon', at: '2026-12-24T10:00:00Z' });
    expect(findTraces([chat, trip], 'lisbon', 5).map((f) => f.trace.ref)).toEqual(['trip:t1', 'chat:c']);
    expect(findTraces([chat, trip], 'lisbon eat', 5).map((f) => f.trace.ref)).toEqual(['chat:c']);
    expect(findTraces([chat, trip], '  ', 5)).toEqual([]);
  });
});

describe('what needs no shared word', () => {
  const lisbon = tripTrace({ id: 't9', title: 'Half term', destination: 'Lisbon', startDate: '2027-02-10', endDate: '2027-02-14', status: 'planned' });
  const paper = (name: string, date: string) => fileTrace({ fileId: name, name: `${name}.pdf`, docType: 'form', summary: 'A scan.', dates: [{ label: 'Expires', date }], amounts: [], keyFacts: [], action: null, at: '2026-12-05T09:00:00Z' });
  const linked = (t: ReturnType<typeof paper>) => linksIn([lisbon, t], '2026-12-25');

  it('puts a passport beside a trip it will not last', () => {
    expect(linked(paper('Passport', '2027-03-21'))[0].why).toEqual(['it runs out on 2027-03-21, within six months of “Half term”']);
    expect(linked(paper('Passport', '2027-02-01'))[0].why[0]).toContain('before “Half term” is over');
  });
  it('leaves one with years on it, an old one, and a paper nobody travels on', () => {
    for (const t of [paper('Passport', '2031-01-01'), paper('Passport', '2020-01-01'), paper('Library card', '2027-03-21')]) expect(linked(t)).toEqual([]);
  });
  it('knows the hotel by one word on the days of the trip, and not by the word alone', () => {
    const hotel = (date: string) => fileTrace({ fileId: 'h', name: 'Lisbon rooms.pdf', docType: 'invoice', summary: 'Two rooms.', dates: [{ label: 'Check in', date }], amounts: [], keyFacts: [], action: null, at: '2026-12-05T09:00:00Z' });
    expect(linked(hotel('2027-02-10'))).toHaveLength(1);
    expect(linked(hotel('2026-06-10'))).toEqual([]);
  });
});

describe('what he reads', () => {
  it('has its dates in words and its streams as a list', () => {
    expect(datesInWords('it runs out on 2027-03-21, within six months')).toBe('it runs out on 21 March 2027, within six months');
    expect(datesInWords('booking 2027-99-99')).toBe('booking 2027-99-99');
    expect(streamsInWords(['calendar', 'email', 'file', 'email'])).toBe('Calendar, email and document');
  });
});
