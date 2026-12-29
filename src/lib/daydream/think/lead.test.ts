import { describe, expect, it } from 'vitest';
import { feedWaiting, leadReason, noteState, rankWaiting, type RankedInput } from './lead';

const now = new Date('2026-12-21T20:00:00Z');
const hoursAgo = (h: number) => new Date(now.getTime() - h * 3_600_000).toISOString();
const note = (id: string, p: Partial<RankedInput> = {}): RankedInput => ({
  id,
  outcome: 'suggest',
  verdict: null,
  stage: 'spotted',
  bucket: 'decide',
  commission: null,
  stale: null,
  raised: false,
  solution: null,
  act: null,
  next: null,
  living: false,
  createdAt: hoursAgo(2),
  ...p,
});
const ids = (ns: RankedInput[]) => ns.map((n) => n.id);

describe('which waiting note leads', () => {
  it('leaves out what he has answered and what is running without him', () => {
    expect(ids(rankWaiting([note('a'), note('b', { bucket: 'done', verdict: 'useful' }), note('c', { bucket: 'motion', stage: 'motion' })], now))).toEqual(['a']);
  });

  it('puts one that is best left under an older plain note', () => {
    expect(ids(rankWaiting([note('left', { thinking: { state: 'leave' }, createdAt: hoursAgo(1) }), note('plain', { createdAt: hoursAgo(60) })], now))).toEqual(['plain', 'left']);
  });

  it('puts a double-check waiting for his OK above a newer plain note', () => {
    const check = note('check', { stage: 'decide', commission: { id: 'c1', state: 'awaiting_approval' }, createdAt: hoursAgo(90) });
    expect(ids(rankWaiting([note('new', { raised: true }), check], now))).toEqual(['check', 'new']);
    expect(feedWaiting(check)).toBe('commission_needs_ok');
    expect(leadReason(check, [])).toBe('Double-check waiting for your OK');
  });

  it('does not let an answered note lead for the draft left on it', () => {
    const draft = { stage: 'decide' as const, outcome: 'research' };
    expect(ids(rankWaiting([note('kept', { ...draft, verdict: 'useful' }), note('plain', { createdAt: hoursAgo(60) }), note('draft', draft)], now))).toEqual(['draft', 'plain', 'kept']);
  });

  it('learns from his answers: a kind he keeps beats a newer kind he turns down', () => {
    const answered = [
      ...['k1', 'k2', 'k3'].map((id) => note(id, { outcome: 'money_analysis', bucket: 'done', verdict: 'useful' })),
      ...['n1', 'n2', 'n3'].map((id) => note(id, { outcome: 'research', bucket: 'done', verdict: 'not_useful' })),
    ];
    const waiting = [note('research', { outcome: 'research', createdAt: hoursAgo(1) }), note('money', { outcome: 'money_analysis', createdAt: hoursAgo(8) })];
    const all = [...waiting, ...answered];
    expect(ids(rankWaiting(all, now))).toEqual(['money', 'research']);
    expect(leadReason(waiting[1], all)).toBe('You kept 3 of the last 3 like this');
    expect(leadReason(waiting[0], all)).toBeNull();
  });

  it('files notes past their date at the bottom, and breaks a tie by the newest', () => {
    const old = note('old', { stale: { until: '2026-12-01', basis: 'stated', why: 'The day has passed' } as RankedInput['stale'], raised: true });
    expect(ids(rankWaiting([old, note('a', { createdAt: hoursAgo(3) }), note('b', { createdAt: hoursAgo(2) })], now))).toEqual(['b', 'a', 'old']);
  });
});

describe('where a note has got to', () => {
  const at = (p: Partial<Parameters<typeof noteState>[0]>) => noteState({ verdict: null, stage: 'spotted', bucket: 'decide', commission: null, review: null, act: null, solution: null, ...p });
  it('is his answer, then what was done, then what is running, and nothing while it is his to answer', () => {
    expect(at({})).toBeNull();
    expect(at({ verdict: 'useful', solution: { state: 'done' } })).toBe('Kept');
    expect(at({ solution: { state: 'done' } })).toBe('Done');
    expect(at({ bucket: 'motion', commission: { id: 'c', state: 'running' } })).toBe('Double-check running');
  });
});
