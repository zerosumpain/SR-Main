import { describe, expect, it } from 'vitest';
import { joinedRules, readJoinedState, remember, signature, toJudge } from './judge';
import { readJoined } from './shape';
import type { Group } from './join';
import { fileTrace, tripTrace } from './traces';

const TODAY = '2026-12-25';
const trip = tripTrace({ id: 't1', title: 'Lisbon in January', destination: 'Lisbon', startDate: '2026-12-30', endDate: '2027-01-15', status: 'planned' });
const passport = fileTrace({ fileId: 'f1', name: 'Travel/passport.pdf', docType: 'form', summary: 'Passport, expires 2027-02-01', dates: [{ label: 'Expires', date: '2027-02-01' }], amounts: [], keyFacts: [], action: 'Renew it', at: '2026-12-20T09:00:00Z' });
const paper = fileTrace({ fileId: 'f2', name: 'lisbon.pdf', docType: 'other', summary: 'A map', dates: [], amounts: [], keyFacts: [], action: null, at: '2026-12-20T09:00:00Z' });
const group = (...traces: Group['traces']): Group => ({ key: traces.map((t) => t.ref).sort().join('|'), traces, strength: 9, why: ['both name Lisbon'] });
const g = group(trip, passport, paper);
const why = 'Your passport runs out 17 days after you land, and Portugal wants 3 months on it.';
const citedText = `${trip.text}\n${passport.text}\n17 days, 3 months`;
const rules = (votes = {}) => joinedRules([g], votes, TODAY);
const ids = rules().items.map((i) => i.id);
const note = (over = {}) => ({ title: 'Your passport and Lisbon', worth: { stake: 'risk', score: 5, why }, citedItems: ids.slice(0, 2), citedText, ...over });

describe('a join, let through or turned back', () => {
  it('says why code put the group together, once', () => {
    expect(rules().items[0].text).toMatch(/^Group 1 \(both name Lisbon\)/);
    expect(rules().items[1].text).toMatch(/^Group 1\n/);
  });
  it('stores what it joins and what it is worth, and reads it back', () => {
    const v = rules().judge(note());
    expect(v).toMatchObject({ ok: true, stake: 'risk', critical: true });
    if (!v.ok) return;
    expect(readJoined(v.evidence)).toMatchObject({ stake: 'risk', why, parts: [{ stream: 'trip', title: 'Lisbon in January', href: '/trips/t1' }, { stream: 'file', title: 'passport.pdf' }] });
  });
  it('turns back two papers, one card, and a group it was never given', () => {
    for (const citedItems of [ids.slice(1), ids.slice(0, 1), ['7#trip:t1', '7#file:f1'], []]) expect(rules().judge(note({ citedItems }))).toMatchObject({ ok: false, reason: expect.stringContaining('two sources') });
  });
  it('turns back one that does not say what it is worth, or makes a figure up', () => {
    expect(rules().judge(note({ worth: null }))).toMatchObject({ ok: false, reason: 'does not say what it is worth' });
    expect(rules().judge(note({ worth: { stake: 'money', score: 5, why: 'You would lose £412 on the flight.' } }))).toMatchObject({ ok: false, reason: expect.stringContaining('£412') });
  });
  it('keeps what is under the bar as left, with its reason', () => {
    const v = rules().judge(note({ worth: { stake: 'plans', score: 2, why } }));
    expect(v).toMatchObject({ ok: false, left: { title: 'Your passport and Lisbon', why } });
  });
  it('asks more of a kind he keeps turning down', () => {
    const worth = { stake: 'plans', score: 3, why };
    expect(rules().judge(note({ worth })).ok).toBe(true);
    expect(rules({ plans: { yes: 0, no: 5 } }).judge(note({ worth })).ok).toBe(false);
  });
});

describe('reading a stored join', () => {
  it('is null for any other note, and for one that is damaged', () => {
    for (const e of [null, [], [{ kind: 'think-card', id: 'x' }], [{ kind: 'think-worth', id: 'fun:80', note: why }], [{ kind: 'think-worth', id: 'money:80', note: why }, { kind: 'think-joined', id: 'email:1', note: '{' }]]) expect(readJoined(e)).toBeNull();
  });
});

describe('what has been looked at', () => {
  const none = readJoinedState(null);
  it('is not looked at again until something in it changes', () => {
    expect(toJudge([g], none, TODAY, { limit: 4, min: 30 })).toHaveLength(1);
    const after = remember(none, [g], new Set(), [], TODAY);
    expect(toJudge([g], after, TODAY, { limit: 4, min: 30 })).toEqual([]);
    const moved = group(trip, { ...passport, text: `${passport.text} now 2027-03-01` }, paper);
    expect(signature(moved)).not.toBe(signature(g));
    expect(toJudge([moved], after, TODAY, { limit: 4, min: 30 })).toHaveLength(1);
  });
  it('writes down what was left, and not what was said', () => {
    expect(remember(none, [g], new Set([g.key]), [], TODAY).left).toEqual([]);
    expect(remember(none, [g], new Set(), [], TODAY).left[0]).toMatchObject({ title: 'Trip and document: Lisbon in January', worth: null, day: TODAY });
    const again = remember(remember(none, [g], new Set(), [], TODAY), [g], new Set(), [{ key: g.key, title: 'x', why, worth: 41 }], TODAY);
    expect(again.left).toHaveLength(1);
    expect(again.left[0].worth).toBe(41);
  });
});
