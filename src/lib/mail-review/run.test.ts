import { beforeEach, describe, expect, it, vi } from 'vitest';
import { WRITE_EVERY, mergeFindings, newRun, newSearch, type Finding, type Now, type OpenedMail, type Run, type Signal, type Written } from './review';
import { slice, type Deps } from './run.server';

// A mailbox with four emails in January 2021 and one piece of marketing.
const box: Record<string, OpenedMail> = Object.fromEntries(
  ['a', 'b', 'c', 'd'].map((id, i) => [id, { id, from: 'Gridwise <h@gridwise.example>', subject: id === 'd' ? 'Your verification code' : 'Your bill', day: `2021-01-0${i + 1}`, text: 'Your Gridwise energy bill is ready to read.', sent: false }]),
);

let run: Run | null;
let signals: Record<string, Signal>;
let findings: Finding[];
let brands: string[];
let written: Written;
let latest: Now | null;
let short: string | null;
const ask = vi.fn();
const now = new Date('2021-02-10T12:00:00Z');

const deps = (): Deps => ({
  mail: {
    accounts: async () => [{ id: 1, email: 'me@x.example' }],
    ids: async (_a, q) => (q.startsWith('(') ? (q.includes('(villa) before:2020/02/01') ? ['b', 'c', 'gone'] : []) : q.includes('after:2021/01/01') ? (q.includes(' category:promotions') ? ['z'] : Object.keys(box)) : []),
    open: async (_a, id) => box[id] ?? null,
    sender: async () => ({ domain: 'rivermart.example', name: 'Rivermart' }),
  },
  ask,
  short: async () => short,
  known: async () => [],
  now: () => now,
  store: {
    loadRun: async () => structuredClone(run),
    updateRun: async (_id, change) => { if (run) change(run); return structuredClone(run); },
    keepBatch: async (_id, _from, batch, change) => {
      for (const s of batch.signals) signals[`${s.id}.${s.n}`] = s;
      brands.push(...batch.brands.map((b) => b.domain));
      change(run!);
      return structuredClone(run);
    },
    keepSearch: async (_id, from, got, change) => {
      if (!run?.search || run.search.id !== from.id) return structuredClone(run);
      for (const s of got.signals ?? []) signals[`${s.id}.${s.n}`] = s;
      findings = mergeFindings(findings, got.findings ?? []);
      change(run, run.search);
      return structuredClone(run);
    },
    keepFindings: async (_id, _from, found, groups, change) => { findings = mergeFindings(findings, found); Object.assign(written, groups); change(run!); return structuredClone(run); },
    loadSignals: async () => Object.values(signals),
    loadBrands: async () => ({}),
    loadFindings: async () => structuredClone(findings),
    loadWritten: async () => ({ ...written }),
    loadNow: async () => latest,
    keepNow: async (_id, now) => { latest = now; },
  },
});

const answers = async (q: string, _s: string, prompt: string) => ({
  usd: 0.01,
  text: q === 'mail-review'
    ? JSON.stringify([...prompt.matchAll(/<email n="(\d+)"/g)].map((m) => ({ n: Number(m[1]), signals: [{ type: 'service', about: 'me', who: 'Gridwise', what: 'Energy bill', feeling: 'none' }] })))
    : JSON.stringify([{ groups: [1], statement: 'John gets his energy from Gridwise.', category: 'situations', time: 'now', weight: 'ordinary' }]),
});

beforeEach(() => {
  run = newRun('r', [{ id: 1, email: 'me@x.example' }], now);
  signals = {};
  findings = [];
  brands = [];
  written = {};
  latest = null;
  short = null;
  ask.mockReset().mockImplementation(answers);
  vi.spyOn(console, 'warn').mockImplementation(() => {});
});

describe('a review from end to end', () => {
  it('counts for free and waits, then reads, writes up, and waits again', async () => {
    await slice(deps(), 60_000);
    expect(run).toMatchObject({ phase: 'counted', counts: { 2021: { mail: 4, marketing: 1 } } });
    expect(ask).not.toHaveBeenCalled();
    await slice(deps(), 60_000);
    expect(ask).not.toHaveBeenCalled();

    run!.phase = 'reading';
    run!.capUsd = 5;
    run!.choice = 'codex/gpt-6-luna';
    await slice(deps(), 60_000);
    expect(run).toMatchObject({ phase: 'ready', read: 3, passed: 1, marketingSeen: 1, signals: 3 });
    expect(ask.mock.calls.every((c) => c[3] === 'codex/gpt-6-luna')).toBe(true);
    expect(brands).toEqual(['rivermart.example']);
    expect(ask.mock.calls.every(([, , prompt]) => !String(prompt).includes('verification code'))).toBe(true);
    expect(findings).toMatchObject([{ statement: 'John gets his energy from Gridwise.', tier: 'suggest', emails: 3, state: 'waiting' }]);
  });

  it('stops at the limit he set', async () => {
    Object.assign(run!, { phase: 'reading', capUsd: 1, usd: 1, counts: { 2021: { mail: 4, marketing: 0 } }, at: { a: 0, lane: 'mail', month: '2021-01', ids: null, done: 0 } });
    await slice(deps(), 60_000);
    expect(run).toMatchObject({ paused: true, read: 0 });
    expect(run!.stopped).toContain('$1.00');
    expect(ask).not.toHaveBeenCalled();
  });

  it('keeps its place when the model is down, and stops only after ten tries', async () => {
    Object.assign(run!, { phase: 'reading', capUsd: 5, counts: { 2021: { mail: 4, marketing: 0 } }, at: { a: 0, lane: 'mail', month: '2021-01', ids: null, done: 0 } });
    ask.mockRejectedValue(new Error('503'));
    await slice(deps(), 60_000);
    expect(run).toMatchObject({ paused: false, failures: 1, read: 0, at: { done: 0 } });
    for (let i = 0; i < 9; i++) await slice(deps(), 60_000);
    expect(run).toMatchObject({ paused: true, at: { month: '2021-01', done: 0 } });
    expect(run!.stopped).toContain('not answering');
    ask.mockImplementation(answers);
    run!.paused = false;
    await slice(deps(), 60_000);
    expect(run).toMatchObject({ phase: 'ready', read: 3 });
  });

  it('waits for room in the plan, and carries on by itself', async () => {
    Object.assign(run!, { phase: 'reading', capUsd: 5, counts: { 2021: { mail: 4, marketing: 0 } }, at: { a: 0, lane: 'mail', month: '2021-01', ids: null, done: 0 } });
    short = '80% used';
    expect(await slice(deps(), 60_000)).toMatchObject({ worked: false });
    expect(run).toMatchObject({ waiting: '80% used', paused: false, failures: 0, read: 0 });
    expect(ask).not.toHaveBeenCalled();
    short = null;
    await slice(deps(), 60_000);
    expect(run).toMatchObject({ waiting: null, phase: 'ready', read: 3 });
  });

  it('carries on from where he stopped it, part way through a month, and keeps what it had', async () => {
    // As a review stopped before there was a way back: the ids gone, the place kept.
    const old: Signal = { id: 'a', n: 0, a: 0, day: '2021-01-01', type: 'service', about: 'me', who: 'Gridwise', what: 'First note', feeling: null, quote: null, amount: null, sensitive: 'none' };
    signals = { 'a.0': old };
    Object.assign(run!, { phase: 'reading', capUsd: 5, read: 2, signals: 1, wroteAt: 2, counts: { 2021: { mail: 4, marketing: 0 } }, at: { a: 0, lane: 'mail', month: '2021-01', ids: null, done: 2 } });
    await slice(deps(), 60_000);
    expect(run).toMatchObject({ phase: 'ready', readAll: true, read: 3, passed: 1 });
    expect(signals['a.0']).toEqual(old);
    expect(Object.keys(signals)).toEqual(['a.0', 'c.0']);
    expect(latest!.latest[0]).toMatchObject({ who: 'Gridwise' });
  });

  it('writes up part way, goes back to reading, and does not repeat itself', async () => {
    const note = (id: string): Signal => ({ id, n: 0, a: 0, day: '2021-02-01', type: 'service', about: 'me', who: 'Gridwise', what: 'Bill', feeling: null, quote: null, amount: null, sensitive: 'none' });
    signals = Object.fromEntries(['x', 'y', 'z'].map((id) => [`${id}.0`, note(id)]));
    Object.assign(run!, { phase: 'reading', capUsd: 5, read: WRITE_EVERY, counts: { 2021: { mail: 4, marketing: 0 } }, at: { a: 0, lane: 'mail', month: '2021-01', ids: null, done: 0 } });
    const seen: string[] = [];
    ask.mockImplementation(async (q: string, s: string, p: string) => {
      seen.push(q);
      if (q === 'mail-review-findings' && p.includes('[not answered yet]')) return { usd: 0, text: JSON.stringify([{ groups: [1], statement: 'John has had Gridwise since 2021.', time: 'now', same: 'M1' }]) };
      return answers(q, s, p);
    });
    await slice(deps(), 60_000);
    expect(seen).toEqual(['mail-review-findings', 'mail-review', 'mail-review-findings']);
    expect(run).toMatchObject({ phase: 'ready', interim: false, wroteAt: WRITE_EVERY + 4 });
    expect(findings).toMatchObject([{ statement: 'John has had Gridwise since 2021.', first: 'John gets his energy from Gridwise.', emails: 6 }]);
  });

  it('looks for one thing in older email, leaves the review where it was, and never reads a noted email again', async () => {
    const old: Signal = { id: 'b', n: 0, a: 0, day: '2019-01-02', type: 'service', about: 'me', who: 'Gridwise', what: 'Noted before', feeling: null, quote: null, amount: null, sensitive: 'none' };
    signals = { 'b.0': old };
    Object.assign(run!, { phase: 'ready', paused: true, readAll: true, capUsd: 5, search: newSearch('s', 'villas') });
    ask.mockImplementation(async (q: string, s: string, p: string) => (s.startsWith('You turn') ? { usd: 0, text: '["villa"]' } : answers(q, s, p)));
    await slice(deps(), 60_000);
    expect(run).toMatchObject({ phase: 'ready', paused: true, search: null, searches: [{ words: 'villas', matched: 3, read: 1, notes: 1, found: 1, problem: null }] });
    expect(signals['b.0']).toEqual(old);
    expect(Object.keys(signals)).toEqual(['b.0', 'c.0']);
    expect(findings).toMatchObject([{ search: 'villas', emails: 2 }]);
  });

  it('gives up on a search that gets no answers, and not on the review', async () => {
    Object.assign(run!, { phase: 'ready', capUsd: 5, search: newSearch('s', 'villas') });
    ask.mockRejectedValue(new Error('503'));
    for (let i = 0; i < 10; i++) await slice(deps(), 60_000);
    expect(run).toMatchObject({ phase: 'ready', paused: false, failures: 0, search: null });
    expect(run!.searches![0].problem).toContain('not answering');
  });

  it('reads no older than twelve months, even when it had got further back', async () => {
    Object.assign(run!, { phase: 'reading', since: undefined, capUsd: 5, read: 5, wroteAt: 5, counts: { 2021: { mail: 99, marketing: 99 } }, at: { a: 0, lane: 'mail', month: '2018-05', ids: ['a', 'b'], done: 1 } });
    await slice(deps(), 60_000);
    expect(run).toMatchObject({ phase: 'ready', readAll: true, read: 5, marketingSeen: 1, span: { mail: 0, marketing: 0 } });
    expect(ask).not.toHaveBeenCalled();
  });

  it('does nothing while paused', async () => {
    run!.paused = true;
    expect(await slice(deps(), 60_000)).toMatchObject({ worked: false });
  });
});
