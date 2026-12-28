import { describe, expect, it } from 'vitest';
import { linksIn } from '../joined/join';
import { calendarTrace, chatTrace, mailTrace, tripTrace, type Trace } from '../joined/traces';
import type { BacklogItem } from '../mail-room';
import { STOCK, backHome, clockDue, owed, readHabit, readHabits, settledAt, whenWords, withFired, type Fired, type Fix } from './habits';
import { cameWhileOut, comingUp, goesWith, momentBrief, momentRules, nearHim, saysIt, type Moment } from './moment';

const now = new Date('2026-12-27T14:00:00Z');
const ago = (m: number) => new Date(+now - m * 60_000);
const fix = (m: number, lat: number, lon: number, over: Partial<Fix> = {}): Fix => ({ ts: ago(m), lat, lon, speedKmh: 0, home: false, ...over });
const own = (over = {}) => ({ id: 'own-1', name: 'At the allotment', on: true, when: { kind: 'settled', minutes: 15, km: 5, match: 'allotment' }, ask: 'What did I say I would plant?', perDay: 2, ring: false, ...over });
const did = (over: Partial<Fired> = {}): Fired => ({ habit: 'settled', key: 'k', at: ago(30).toISOString(), came: 'nothing', about: 'Lakeside', things: 2, rang: false, ...over });

describe('settling somewhere', () => {
  it('is staying about one area for long enough, and walking round it still counts', () => {
    const at = settledAt([fix(40, 11, 9), fix(22, 11.2, 9.2), fix(12, 11.202, 9.2), fix(1, 11.2, 9.201)], 20, now);
    expect(at?.since).toEqual(ago(22));
    expect(settledAt([fix(40, 11, 9), fix(12, 11.2, 9.2), fix(1, 11.2, 9.2)], 20, now)).toBeNull();
  });
  it('is not driving through, or a phone last heard from long ago', () => {
    expect(settledAt([fix(22, 11.2, 9.2), fix(1, 11.2, 9.2, { speedKmh: 48 })], 20, now)).toBeNull();
    expect(settledAt([fix(90, 11.2, 9.2), fix(60, 11.2, 9.2)], 20, now)).toBeNull();
  });
  it('still counts when the app has gone quiet because the phone is still', () => {
    expect(settledAt([fix(45, 11.2, 9.2), fix(25, 11.2, 9.2)], 20, now)).not.toBeNull();
  });
});

describe('getting home', () => {
  const h = (m: number, home: boolean) => fix(m, 0, 0, { home });
  it('is home for a few minutes after hours out', () => {
    expect(backHome([h(600, true), h(500, false), h(200, false), h(10, true), h(5, true)], 5, now)).toEqual({ left: ago(500), back: ago(10) });
  });
  it('is not a short trip, a day at home, or the moment he is through the door', () => {
    expect(backHome([h(600, true), h(100, false), h(10, true)], 5, now)).toBeNull();
    expect(backHome([h(600, true), h(10, true)], 5, now)).toBeNull();
    expect(backHome([h(600, true), h(500, false), h(2, true)], 5, now)).toBeNull();
    expect(backHome([h(600, true), h(500, false)], 5, now)).toBeNull();
  });
});

describe('a time of the week', () => {
  const sunday = { kind: 'clock' as const, days: [0], at: '18:00' };
  it('comes on its day, on London’s clock, and not hours late', () => {
    expect(clockDue(sunday, new Date('2026-12-27T18:01:00Z'))).toBe(true);
    expect(clockDue(sunday, new Date('2026-12-27T17:59:00Z'))).toBe(false);
    expect(clockDue(sunday, new Date('2026-12-27T21:00:00Z'))).toBe(false);
    expect(clockDue(sunday, new Date('2026-12-28T18:01:00Z'))).toBe(false);
    // 18:01 in summer is 17:01 by the server.
    expect(clockDue(sunday, new Date('2027-07-04T17:01:00Z'))).toBe(true);
  });
});

describe('one occasion', () => {
  const h = STOCK[0];
  it('is looked at once, and gets a second go only when nobody answered', () => {
    expect(owed([], h, 'k', now)).toBe(true);
    expect(owed([did()], h, 'k', now)).toBe(false);
    expect(owed([did({ came: 'empty' })], h, 'k', now)).toBe(false);
    expect(owed([did({ came: 'unread' })], h, 'k', now)).toBe(true);
    expect(owed([did({ came: 'unread' }), did({ came: 'unread' })], h, 'k', now)).toBe(false);
  });
  it('stops at so many a day, and what asked no model does not use one up', () => {
    const two = { id: 'settled', perDay: 2 };
    expect(owed([did({ key: 'a' }), did({ key: 'b' })], two, 'c', now)).toBe(false);
    expect(owed([did({ key: 'a' }), did({ key: 'b', came: 'empty' })], two, 'c', now)).toBe(true);
    expect(owed([did({ key: 'a' }), did({ key: 'b', habit: 'home' })], two, 'c', now)).toBe(true);
  });
  it('is kept for a while, and not for ever', () => {
    let list: Fired[] = [];
    for (let i = 0; i < 250; i++) list = withFired(list, did({ key: `k${i}` }));
    expect([list.length, list.at(-1)!.key]).toEqual([200, 'k249']);
  });
});

describe('his habits', () => {
  it('are the built-in ones as he left them, then his own, and a bad one is dropped', () => {
    const kept = readHabits([{ ...STOCK[2], on: false }, own(), { id: 'x' }]);
    expect(kept.map((h) => [h.id, h.on])).toEqual([['settled', true], ['heading', true], ['home', false], ['diary', true], ['week', true], ['own-1', true]]);
  });
  it('say what is wrong with one, to him', () => {
    expect(readHabit(own())).toMatchObject({ name: 'At the allotment' });
    expect(readHabit(own({ name: ' ' }))).toBe('Give it a name.');
    expect(readHabit(own({ ask: '' }))).toBe('Say what it should think about.');
    expect(readHabit(own({ when: { kind: 'settled', minutes: 1, km: 5 } }))).toMatch(/Minutes/);
    expect(readHabit(own({ when: { kind: 'clock', days: [9], at: '08:00' } }))).toMatch(/day/);
    expect(readHabit(own({ when: { kind: 'clock', days: [1], at: '8am' } }))).toMatch(/time/);
    expect(readHabit(own({ when: { kind: 'heading' } }))).toMatch(/when/);
    expect(readHabit({ ...STOCK[0], when: { kind: 'home', hours: 5 } })).toMatch(/built-in/);
  });
  it('may ring only where one already did', () => {
    expect(STOCK.filter((h) => h.ring).map((h) => h.id)).toEqual(['settled', 'heading']);
  });
  it('read as sentences', () => {
    expect(STOCK.map((h) => whenWords(h.when))).toEqual([
      'When you have been somewhere at least 5 km from home for 10 minutes', 'When you are clearly on the way to somewhere you go', 'When you get home after 5 hours or more out', '1 h 30 min before something with a time in the diary', 'Every Sunday at 18:00',
    ]);
  });
});

const today = '2026-12-27';
const item = (id: string, over: Record<string, unknown> = {}, facts: Record<string, unknown> = {}) => mailTrace({
  id, source: 'gmail', refId: `gmail:${id}`, accountEmail: 'a@example.test', observedAt: '2026-12-26T09:00:00Z', kind: null, title: 'A letter', senderDomain: 'shop.example', category: 'personal', needsAction: false, actionBy: null, model: null, consideration: null, ...over,
  facts: { summary: 'A letter.', category: 'personal', parties: [], amounts: [], dates: [], asks: [], documents: [], action: null, change: null, ...facts },
} as unknown as BacklogItem)!;

describe('what bears on where he has turned up', () => {
  const spot = { name: 'Lakeside Conference Centre', address: '4 Quay Road, Lakeside', lat: 11.2, lon: 9.2 };
  const trip = tripTrace({ id: 't1', title: 'Three days away', destination: 'Lakeside', startDate: '2026-12-26', endDate: '2026-12-29', status: 'planned' });
  const near = { ...item('near'), at: { name: 'The boathouse', lat: 11.25, lon: 9.22 } };
  const far = { ...item('far'), at: { name: 'Harbour Expo', lat: 8.6, lon: 10.9 } };
  it('is the trip he is on, what is close by, and what names the town', () => {
    const town: Trace = { ...item('town'), town: 'Lakeside' };
    expect(nearHim([far, near, town, trip, item('none')], spot, today).map((t) => t.ref).sort()).toEqual([near.ref, town.ref, trip.ref].sort());
  });
  it('is not something old and finished with, or where a phone has been', () => {
    const old = { ...near, ref: 'email:old', day: '2026-08-01', dates: ['2026-08-09'] };
    expect(nearHim([old, { ...near, ref: 'place:p1', stream: 'place' }], spot, today)).toEqual([]);
  });
});

describe('what bears on the other moments', () => {
  const event = calendarTrace({ title: 'Claim meeting with Pawsafe', start: '2026-12-27T15:00:00Z', end: '2026-12-27T16:00:00Z', location: null })!;
  it('goes with a diary entry by more than sharing its day', () => {
    const claim = item('claim', { title: 'Your Pawsafe claim needs a paper' }, { summary: 'Pawsafe needs an invoice.', parties: [{ name: 'Pawsafe', role: 'insurer' }] });
    const sameDay = item('same', { title: 'Parcel today' }, { summary: 'A parcel.', dates: [{ label: 'Arrives', date: today, kind: 'event' }] });
    const all = [{ ...event, names: ['Pawsafe'] }, claim, sameDay];
    expect(goesWith(all, linksIn(all, today), event.ref).map((t) => t.ref)).toEqual([claim.ref]);
  });
  it('came while he was out, and wants something of him', () => {
    const asks = item('asks', { needsAction: true });
    expect(cameWhileOut([asks, item('idle'), item('before', { needsAction: true, observedAt: '2026-12-20T09:00:00Z' }), event], '2026-12-26', today).map((t) => t.ref)).toEqual([asks.ref]);
  });
  it('is in the week ahead, or says his own words', () => {
    const later = calendarTrace({ title: 'Dentist', start: '2027-02-10T10:00:00Z', end: null, location: null } as never)!;
    expect(comingUp([event, later], today).map((t) => t.ref)).toEqual([event.ref]);
    const chat = chatTrace({ id: 'c1', title: 'Seed potatoes', opening: 'Which to plant first', at: '2026-12-20T09:00:00Z' });
    expect(saysIt([chat, event], 'What should I plant next?').map((t) => t.ref)).toEqual([chat.ref]);
  });
});

describe('what the model is asked, and how its note is judged', () => {
  const chat = chatTrace({ id: 'c1', title: 'Seed potatoes', opening: 'Which to plant', at: '2026-12-20T09:00:00Z' });
  const m: Moment = { key: 'k', ref: 'place:p1', about: 'The allotment', card: 'John is at the allotment.', href: null, found: [chat], anyway: true };
  const rules = (ring: boolean) => momentRules(own() as never, m, {}, { mayRing: ring });
  const note = (over = {}) => ({ title: 'Plant the earlies', worth: { stake: 'plans', score: 4, why: 'You are there now, and it is a walk back.' }, citedItems: [m.ref, chat.ref], citedText: chat.text, citedTools: ['joined_item'], ...over });
  it('puts his words first, and the moment on the first card', () => {
    expect(momentBrief('settled', 'What did I say I would plant?')).toContain('"What did I say I would plant?"');
    expect(momentBrief('settled', '')).not.toContain('OWN WORDS');
    expect(rules(true).items[0]).toMatchObject({ ref: m.ref, text: m.card });
  });
  it('rings only when he has said it may', () => {
    expect(rules(true).judge(note())).toMatchObject({ ok: true, critical: true });
    expect(rules(false).judge(note())).toMatchObject({ ok: true, critical: false });
  });
  it('keeps what is private off his phone when he may be with people', () => {
    const quiet: Trace = { ...chat, quiet: true };
    const at = (company: boolean) => momentRules(own() as never, { ...m, found: [quiet], company }, {}, { mayRing: true }).judge(note());
    expect(at(true)).toMatchObject({ ok: true, critical: false });
    expect(at(false)).toMatchObject({ ok: true, critical: true });
  });
  it('refuses one with nothing behind it but the moment', () => {
    expect(rules(true).judge(note({ citedItems: [m.ref] }))).toMatchObject({ ok: false });
    expect(rules(true).judge(note({ citedItems: [chat.ref] }))).toMatchObject({ ok: false });
  });
});
