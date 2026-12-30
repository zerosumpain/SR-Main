import { describe, expect, it } from 'vitest';
import { mailTrace } from './joined/traces';
import { itemText, timeCritical, type BacklogItem, type Facts } from './mail-room';
import { PARTS, PART_MAX, SEATS_EACH, inOrder, rankItem, seatsFirst } from './rank';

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
    expect(score(item('a', '2026-12-20', { needsAction: true }, asks))).toBeGreaterThan(28);
    expect(score(item('b', '2024-12-20', { needsAction: true }, asks))).toBe(0);
  });
  it('lets an old email back up when its date is close', () => {
    const renewal = item('a', '2025-12-30', {}, { dates: [{ label: 'Cover renews', date: '2026-12-28', kind: 'renewal' }] });
    expect(score(renewal)).toBeGreaterThan(score(item('b', '2026-12-25')));
    expect(rankItem(renewal, now).why.date).toBe('Cover renews in 3 days');
  });
  it('does not count a date that has gone, but does his own deadline missed by a day', () => {
    expect(rankItem(item('a', '2026-12-01', {}, { dates: [{ label: 'Due', date: '2026-12-20', kind: 'due' }] }), now).points.date).toBe(0);
    expect(rankItem(item('b', '2026-12-01', { needsAction: true, actionBy: '2026-12-24' }), now)).toMatchObject({ points: { date: 32, ask: 12 }, why: { date: 'To do by 1 day ago' } });
  });
  it('halves marketing', () => {
    const half = Math.round(score(item('b', '2026-12-25')) / 2);
    expect(score(item('a', '2026-12-25', { kind: 'bulk', category: null }))).toBe(half);
    // Most of it is not sent as bulk: the reader's word for it is what counts.
    expect(score(item('c', '2026-12-25', { kind: 'notification', category: 'offer' }))).toBe(half);
    expect(score(item('d', '2026-12-25', { kind: 'correspondence', category: 'newsletter' }))).toBe(half);
    expect(score(item('e', '2026-12-25', { kind: 'bulk', category: 'bill' }))).toBe(score(item('b', '2026-12-25')));
  });
  it('marks down a failed run, and nothing else GitHub writes', () => {
    const github = (title: string | null, over: Partial<BacklogItem> = {}) => item('g', '2026-12-25', { kind: 'notification', category: 'work', needsAction: true, senderDomain: 'github.com', title, ...over },
      { dates: [{ label: 'Workflow run finished', date: '2026-12-25', kind: 'event' }], action: { what: 'Look at the failed job', by: null } });
    for (const title of ['[acorn/shed] Run failed: CI - main (abc1234)', '[acorn/shed] PR run failed: CI - a branch (abc1234)']) {
      const r = rankItem(github(title), now);
      expect(r).toMatchObject({ score: 8, points: { date: 0 }, why: { date: '' } });
      expect(r.why.recent).toContain('a session follows up');
      expect(r.score).toBeLessThan(score(item('receipt', '2026-12-25')));
      expect(timeCritical(github(title, { actionBy: '2026-12-26' }), now)).toBe(false);
      expect(itemText(github(title))).toContain('needs nothing from him');
      expect(mailTrace(github(title))).toMatchObject({ dates: [], asks: false });
    }
    for (const title of ['[GitHub] Please review this sign in', 'Your bill: a run failed to pay', null]) expect(score(github(title)), String(title)).toBe(72);
    // Only GitHub's own: a person can write the same words.
    expect(score(github('[acorn/shed] Run failed: CI', { senderDomain: 'post.test' }))).toBe(72);
  });
  it('puts a bill due in a month above a sale that ends today', () => {
    const on = (date: string) => ({ dates: [{ label: 'Ends', date, kind: 'expiry' }] });
    expect(score(item('a', '2026-12-23', { category: 'bill', needsAction: true }, on('2027-01-20')))).toBeGreaterThan(score(item('b', '2026-12-25', { kind: 'notification', category: 'offer' }, on('2026-12-25'))));
  });
  it('adds up to what it shows, and never past each maximum', () => {
    const r = rankItem(item('a', '2026-12-25', { needsAction: true, actionBy: '2026-12-26' }, { amounts: [{ label: 'x', minor: 90_000, currency: 'GBP' }], change: { what: 'Price', from: '1', to: '2' }, sentTo: 'reply' }), now);
    expect(r.points).toEqual({ ...PART_MAX, ambition: undefined });
    expect(r.score).toBe(100);
    expect(PARTS.every((p) => r.why[p])).toBe(true);
  });
  it('puts a person who wrote to him first, and one who answered him above that', () => {
    const to = (sentTo: Facts['sentTo'], over: Partial<BacklogItem> = {}, on = '2026-12-24', name = 'Pat Reed') => item(`${sentTo}`, on, over, { sentTo, parties: [{ name, role: 'sender' }] });
    expect(score(to('reply'))).toBeGreaterThan(score(to('direct')));
    expect(score(to('direct'))).toBeGreaterThan(score(to('copied')));
    for (const none of ['copied', 'answered', 'none', undefined] as const) expect(rankItem(to(none), now).points.you).toBe(0);
    // A receipt with no mailing headers looks written to him, and is not. An answer is one whatever it is about.
    expect(rankItem(to('direct', { category: 'receipt' }), now).points.you).toBe(0);
    // Nor is one from an address only machines use.
    for (const kind of ['bulk', 'notification']) expect(rankItem(to('direct', { kind }), now).points.you).toBe(0);
    expect(rankItem(to('reply', { category: 'offer', kind: 'bulk' }), now)).toMatchObject({ points: { you: 20 }, why: { you: 'Answers what you wrote' } });
    // Nor from a firm, whatever address it uses.
    for (const [name, senderDomain] of [['Acorn Flights', 'acorn.test'], ['Acorn', 'hotmail.com'], ['The Garden Lottery', 'draw.test'], ['Oakfield College', 'oakfield.test'], ['Garden Supplies Ltd', 'post.test']]) expect(rankItem(to('direct', { senderDomain }, '2026-12-24', name), now).points.you, name).toBe(0);
    expect(rankItem(to('direct', { senderDomain: 'reedjoinery.test' }), now).points.you).toBeGreaterThan(0);
    // It still gives way to something that is due.
    expect(score(to('direct'))).toBeLessThan(score(item('due', '2026-12-24', { needsAction: true, actionBy: '2026-12-27' })));
  });
  it('keeps a sender together when they are level', () => {
    const rows = [item('1', '2025-12-01', { senderDomain: 'z.test' }), item('2', '2025-12-02', { senderDomain: 'b.test' }), item('3', '2025-12-03', { senderDomain: 'z.test' })].map((i) => ({ item: i, rank: rankItem(i, now) }));
    expect(inOrder(rows).map((r) => r.item.id)).toEqual(['2', '3', '1']);
  });
});

describe('who gets a seat', () => {
  const rows = (...from: Array<string | null>) => from.map((senderDomain, i) => ({ item: item(`${i}`, '2026-12-25', { senderDomain }) }));
  const ids = (xs: ReturnType<typeof rows>) => xs.map((x) => x.item.id);
  it('lets no sender fill the table, and drops nobody', () => {
    const out = seatsFirst(rows('ci.test', 'ci.test', 'ci.test', 'ci.test', 'bank.test', 'shop.test'), 4);
    expect(ids(out)).toEqual(['0', '1', '4', '5', '2', '3']);
    expect(SEATS_EACH).toBe(2);
  });
  it('leaves no seat empty for the sake of it', () => {
    expect(ids(seatsFirst(rows('ci.test', 'ci.test', 'ci.test', 'bank.test'), 4))).toEqual(['0', '1', '2', '3']);
  });
  it('does not take everybody at one mail firm for one sender', () => {
    expect(ids(seatsFirst(rows('gmail.com', 'gmail.com', 'gmail.com', 'bank.test', null), 3))).toEqual(['0', '1', '2', '3', '4']);
  });
});

describe('something about an ambition', () => {
  const aims = [{ id: 'a1', words: 'Play a whole piece on the piano without stopping' }];
  const tuner = item('a', '2026-12-25', { title: 'A piano tuner near you' });
  it('scores for it, and says so', () => {
    const r = rankItem(tuner, now, aims);
    expect(r.points.ambition).toBe(PART_MAX.ambition);
    expect(r.score).toBe(rankItem(tuner, now).score + PART_MAX.ambition);
    expect(r.why.ambition).toBeTruthy();
  });
  it('changes nothing with none, or for anything else', () => {
    expect(rankItem(tuner, now, [])).toEqual(rankItem(tuner, now));
    expect(rankItem(item('b', '2026-12-25'), now, aims)).toEqual(rankItem(item('b', '2026-12-25'), now));
    expect('ambition' in rankItem(tuner, now).points).toBe(false);
  });
});
