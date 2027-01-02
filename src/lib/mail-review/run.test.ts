import { beforeEach, describe, expect, it, vi } from 'vitest';
import { newRun, type Finding, type OpenedMail, type Run, type Signal } from './review';
import { slice, type Deps } from './run.server';

// A mailbox with four emails in January 2021 and one piece of marketing.
const box: Record<string, OpenedMail> = Object.fromEntries(
  ['a', 'b', 'c', 'd'].map((id, i) => [id, { id, from: 'Gridwise <h@gridwise.example>', subject: id === 'd' ? 'Your verification code' : 'Your bill', day: `2021-01-0${i + 1}`, text: 'Your Gridwise energy bill is ready to read.', sent: false }]),
);

let run: Run | null;
let signals: Record<string, Signal>;
let findings: Finding[];
let brands: string[];
let short: string | null;
const ask = vi.fn();
const now = new Date('2021-02-10T12:00:00Z');

const deps = (): Deps => ({
  mail: {
    accounts: async () => [{ id: 1, email: 'me@x.example' }],
    ids: async (_a, q) => (q.includes('after:2021/01/01') ? (q.includes(' category:promotions') ? ['z'] : Object.keys(box)) : []),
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
    keepFindings: async (_id, _from, found, change) => { findings.push(...found); change(run!); return structuredClone(run); },
    loadSignals: async () => Object.values(signals),
    loadBrands: async () => ({}),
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

  it('does nothing while paused', async () => {
    run!.paused = true;
    expect(await slice(deps(), 60_000)).toMatchObject({ worked: false });
  });
});
