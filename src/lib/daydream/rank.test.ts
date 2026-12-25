import { describe, expect, it } from 'vitest';
import type { BacklogItem, Facts } from './mail-room';
import { PARTS, PART_MAX, inOrder, rankItem } from './rank';

const now = new Date('2026-12-25T12:00:00Z');
const item = (id: string, observedAt: string, over: Partial<BacklogItem> = {}, facts: Partial<Facts> = {}): BacklogItem => ({
  id, source: 'gmail', refId: `gmail:${id}`, accountEmail: 'me@example.test', observedAt: `${observedAt}T09:00:00Z`, kind: 'correspondence', title: 't', senderDomain: 'a.test', category: 'other',
  needsAction: false, actionBy: null, model: 'm', consideration: null, ...over,
  facts: { summary: 's', category: 'other', parties: [], amounts: [], dates: [], asks: [], documents: [], action: null, change: null, ...facts },
});
const score = (i: BacklogItem) => rankItem(i, now).score;

describe('what is looked at first', () => {
  it('puts last week above two years ago, all else the same', () => {
    const asks = { asks: [{ waitingOn: 'me' as const, what: 'Reply' }] };
    expect(score(item('a', '2026-12-20', { needsAction: true }, asks))).toBeGreaterThan(35);
    expect(score(item('b', '2024-12-20', { needsAction: true }, asks))).toBe(0);
  });
  it('lets an old email back up when its date is close', () => {
    const renewal = item('a', '2025-12-30', {}, { dates: [{ label: 'Cover renews', date: '2026-12-28', kind: 'renewal' }] });
    expect(score(renewal)).toBeGreaterThan(score(item('b', '2026-12-25')));
    expect(rankItem(renewal, now).why.date).toBe('Cover renews in 3 days');
  });
  it('does not count a date that has gone, but does his own deadline missed by a day', () => {
    expect(rankItem(item('a', '2026-12-01', {}, { dates: [{ label: 'Due', date: '2026-12-20', kind: 'due' }] }), now).points.date).toBe(0);
    expect(rankItem(item('b', '2026-12-01', { needsAction: true, actionBy: '2026-12-24' }), now)).toMatchObject({ points: { date: 40, ask: 15 }, why: { date: 'To do by 1 day ago' } });
  });
  it('halves marketing', () => {
    const half = Math.round(score(item('b', '2026-12-25')) / 2);
    expect(score(item('a', '2026-12-25', { kind: 'bulk', category: null }))).toBe(half);
    // Most of it is not sent as bulk: the reader's word for it is what counts.
    expect(score(item('c', '2026-12-25', { kind: 'notification', category: 'offer' }))).toBe(half);
    expect(score(item('d', '2026-12-25', { kind: 'correspondence', category: 'newsletter' }))).toBe(half);
    expect(score(item('e', '2026-12-25', { kind: 'bulk', category: 'bill' }))).toBe(score(item('b', '2026-12-25')));
  });
  it('puts a bill due in a month above a sale that ends today', () => {
    const on = (date: string) => ({ dates: [{ label: 'Ends', date, kind: 'expiry' }] });
    expect(score(item('a', '2026-12-23', { category: 'bill', needsAction: true }, on('2027-01-20')))).toBeGreaterThan(score(item('b', '2026-12-25', { kind: 'notification', category: 'offer' }, on('2026-12-25'))));
  });
  it('adds up to what it shows, and never past each maximum', () => {
    const r = rankItem(item('a', '2026-12-25', { needsAction: true, actionBy: '2026-12-26' }, { amounts: [{ label: 'x', minor: 90_000, currency: 'GBP' }], change: { what: 'Price', from: '1', to: '2' } }), now);
    expect(r.points).toEqual(PART_MAX);
    expect(r.score).toBe(100);
    expect(PARTS.every((p) => r.why[p])).toBe(true);
  });
  it('keeps a sender together when they are level', () => {
    const rows = [item('1', '2025-12-01', { senderDomain: 'z.test' }), item('2', '2025-12-02', { senderDomain: 'b.test' }), item('3', '2025-12-03', { senderDomain: 'z.test' })].map((i) => ({ item: i, rank: rankItem(i, now) }));
    expect(inOrder(rows).map((r) => r.item.id)).toEqual(['2', '3', '1']);
  });
});
