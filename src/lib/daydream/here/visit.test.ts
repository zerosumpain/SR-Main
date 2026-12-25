import { describe, expect, it } from 'vitest';
import { calendarTrace, chatTrace, mailTrace, researchTrace, tripTrace, type Trace } from '../joined/traces';
import type { BacklogItem } from '../mail-room';
import { bearsOn, placeCard, visitBrief, visitRules, worthALook, type Visit } from './visit';

const today = '2026-12-25';
const visit = (over: Partial<Visit> = {}): Visit => ({ id: 'p1', name: 'Grandparents', kind: 'home', people: true, arriving: null, since: '14:05', days: ['2026-12-02', '2026-12-09'], ...over });
const trip = tripTrace({ id: 't1', title: 'Lodge week', destination: 'Pinewood, Yorkshire', startDate: '2027-02-10', endDate: '2027-02-14', status: 'planned' });
const chat = chatTrace({ id: 'c1', title: 'Cottage for eight', opening: 'Find a cottage at Easter with room for my parents', at: '2026-12-18T09:00:00Z' });
const pumps = researchTrace({ id: 'r1', topic: 'Heat pump tariffs', status: 'done', at: '2026-12-20T09:00:00Z' });
const clinic = calendarTrace({ title: 'Appointment', start: '2026-12-29T10:00:00Z', end: null, location: 'Northfield Hospital' } as never)!;
const raw = {
  id: 'e1', source: 'gmail', refId: 'gmail:x', accountEmail: 'a@example.test', observedAt: '2026-12-10T09:00:00Z', kind: null, title: 'Your appointment', senderDomain: 'clinic.example', category: 'appointment', needsAction: true, actionBy: null, model: null, consideration: null,
  facts: { summary: 'Bring your referral to Northfield Hospital.', category: 'appointment', parties: [{ name: 'Northfield Hospital', role: 'sender' }], amounts: [], dates: [{ label: 'Appointment', date: '2026-12-29', kind: 'event' }], asks: [], documents: [], action: null, change: null },
} as unknown as BacklogItem;
const letter = mailTrace(raw)!;
const all: Trace[] = [trip, chat, pumps, clinic, letter];
const refs = (v: Visit) => bearsOn(all, v, today).map((t) => t.ref);

describe('what bears on a visit', () => {
  it('at somebody’s home is what they might plan together, and what names them', () => {
    expect(refs(visit())).toEqual(expect.arrayContaining([trip.ref, chat.ref]));
    expect(refs(visit())).not.toContain(pumps.ref);
    expect(refs(visit())[0]).toBe(chat.ref);
  });
  it('anywhere else is what names the place, by its telling words', () => {
    const hospital = visit({ name: 'Northfield Hospital', kind: 'Hospital', people: false });
    expect(refs(hospital).sort()).toEqual([clinic.ref, letter.ref].sort());
    expect(refs(visit({ name: 'Town Centre', people: false }))).toEqual([]);
  });
  it('is not every email that says the town, or every letter to parents', () => {
    const says = (title: string) => mailTrace({ ...raw, id: title, title, facts: { ...raw.facts!, summary: title, parties: [] } })!;
    const station = visit({ name: 'Northfield Train Station', people: false });
    expect(bearsOn([says('Bin days in Northfield')], station, today)).toEqual([]);
    expect(bearsOn([says('Your ticket from Northfield train station')], station, today)).toHaveLength(1);
    expect(bearsOn([says('Dear parents, the school closes early')], visit(), today)).toEqual([]);
    expect(bearsOn([says('Lunch with my parents')], visit(), today)).toHaveLength(1);
  });
  it('is worth a cycle at a home he does not go to daily, or when something names the place', () => {
    expect(worthALook(visit(), [], today)).toBe(true);
    expect(worthALook(visit({ days: Array.from({ length: 9 }, (_, i) => `2026-12-${String(i + 10)}`) }), [], today)).toBe(false);
    expect(worthALook(visit({ name: 'Corner Shop', people: false }), [], today)).toBe(false);
    expect(worthALook(visit({ name: 'Northfield Hospital', people: false }), [letter], today)).toBe(true);
  });
});

describe('what the cycle is told', () => {
  it('knows he may only be on his way', () => {
    expect(placeCard(visit({ arriving: '14:20', since: null }))).toContain('may be wrong');
    expect(placeCard(visit())).toBe('John is at Grandparents, since 14:05. Somebody lives there. He was last there on Wednesday 9 December, and on 2 days in the last ninety.');
  });
  it('asks for a thing to book or raise at a home, and an errand elsewhere', () => {
    expect(visitBrief(visit())).toContain('book or plan TOGETHER');
    expect(visitBrief(visit({ people: false }))).not.toContain('TOGETHER');
  });
});

describe('its note', () => {
  const rules = (mayRing = true) => visitRules(visit(), [trip, chat], {}, { mayRing });
  const worth = (score: number) => ({ stake: 'plans', score, why: 'Easter needs all of you to agree, and you are all there.' });
  const judge = (over: Partial<Parameters<ReturnType<typeof rules>['judge']>[0]> = {}, ring = true) =>
    rules(ring).judge({ title: 'Settle the Easter cottage', worth: worth(4), citedItems: ['place:p1', chat.ref], citedText: chat.text, citedTools: ['joined_item'], ...over });
  it('reaches him when it rests on something he holds and is worth his time there', () => {
    expect(judge()).toMatchObject({ ok: true, critical: true, stake: 'plans' });
    expect(judge({}, false)).toMatchObject({ ok: true, critical: false });
    expect(judge({ worth: worth(3) })).toMatchObject({ ok: true, critical: false });
    expect(judge({ worth: worth(2) })).toMatchObject({ ok: false, left: { key: 'place:p1' } });
  });
  it('is refused when all it has is that he is there', () => {
    expect(judge({ citedItems: ['place:p1'] })).toMatchObject({ ok: false });
    expect(judge({ citedItems: ['place:p1'], citedTools: ['joined_item', 'situation', 'household'] })).toMatchObject({ ok: false });
    expect(judge({ citedItems: [chat.ref] })).toMatchObject({ ok: false });
  });
  it('may rest on something it found for itself', () => {
    expect(judge({ citedItems: ['place:p1'], citedTools: ['joined_item', 'backlog'] })).toMatchObject({ ok: true });
  });
  it('does not light up his phone in company with something private', () => {
    const priv = { ...chat, quiet: true as const };
    const r = visitRules(visit(), [priv], {}, { mayRing: true }).judge({ title: 'Settle it', worth: worth(5), citedItems: ['place:p1', priv.ref], citedText: priv.text });
    expect(r).toMatchObject({ ok: true, critical: false });
    const clinicVisit = visit({ name: 'Northfield Hospital', people: false });
    expect(visitRules(clinicVisit, [{ ...letter, quiet: true }], {}, { mayRing: true }).judge({ title: 'Bring the form', worth: worth(4), citedItems: ['place:p1', letter.ref], citedText: letter.text })).toMatchObject({ ok: true, critical: true });
  });
});
