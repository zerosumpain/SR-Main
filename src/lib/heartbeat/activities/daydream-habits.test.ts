import { beforeEach, describe, expect, it, vi } from 'vitest';
import { STOCK, type Fired, type Habit } from '$lib/daydream/habits/habits';
import { chatTrace } from '$lib/daydream/joined/traces';

const h = vi.hoisted(() => ({ on: null as unknown, habits: [] as unknown[], asked: null as string | null, cleared: 0, fired: [] as unknown[], moments: {} as Record<string, unknown>, tried: [] as Array<[string, boolean]>, found: [] as unknown[], allowed: true, think: {} as Record<string, unknown>, thought: 0, rules: null as unknown, saved: null as unknown }));

vi.mock('$lib/server/models/settings', () => ({ getSetting: vi.fn(async () => h.on), setSetting: vi.fn(async () => {}), deleteSetting: vi.fn(async () => {}) }));
vi.mock('$lib/daydream/budget', () => ({ quotaGuard: () => ({ check: async () => ({ allowed: h.allowed, reason: 'day spent', status: { plan: { depth: 'standard' } } }), begin: async () => {}, end: async () => ({ weeklyPct: 0.1 }) }) }));
vi.mock('$lib/daydream/model', () => ({ resolveDaydreamModel: vi.fn(async () => ({ provider: 'codex', modelId: 'm' })) }));
vi.mock('$lib/daydream/looks.server', () => ({ openLook: vi.fn(async () => ({ step: () => {}, checking: () => {}, close: async () => {} })) }));
vi.mock('$lib/daydream/joined/joined.server', () => ({ loadVotes: vi.fn(async () => ({})) }));
vi.mock('$lib/daydream/here/here.server', () => ({ THERE_POINTS: { recent: 0, date: 0, ask: 0, stake: 0, fit: 60 }, loadHereState: vi.fn(async () => ({ looked: {}, read: {}, rang: [], visited: {} })), saveHereState: vi.fn(async (s: unknown) => { h.saved = s; }) }));
vi.mock('$lib/daydream/habits/habits.server', () => ({
  loadHabits: vi.fn(async () => ({ habits: h.habits, fired: h.fired, asked: h.asked })), askedDone: vi.fn(async () => { h.cleared++; }), noteFired: vi.fn(async (f: unknown) => { h.fired.push(f); }),
  momentOf: vi.fn(async (x: Habit, _f: unknown, _n: unknown, asked: boolean) => { h.tried.push([x.id, asked]); return h.moments[x.id] ?? null; }),
}));
vi.mock('$lib/daydream/think/run', () => ({ runThink: vi.fn(async (o: { joined: unknown }) => { h.thought++; h.rules = o.joined; return h.think; }) }));

import { daydreamHabits } from './daydream-habits';

const chat = chatTrace({ id: 'c1', title: 'Ferry times', opening: '', at: '2026-12-20T09:00:00Z' });
const moment = (over = {}) => ({ key: 'spot:1', ref: 'place:p1', about: 'Lakeside', card: 'John is at Lakeside.', href: null, anyway: false, gather: async () => h.found, ...over });
const run = () => daydreamHabits.run({ now: new Date('2026-12-27T14:00:00Z'), config: {}, action: { id: 'a' } } as never);
const fired = () => h.fired as Fired[];

beforeEach(() => Object.assign(h, {
  on: null, habits: STOCK, asked: null, cleared: 0, fired: [], moments: { settled: moment() }, tried: [], found: [chat], allowed: true, thought: 0, rules: null, saved: null,
  think: { notes: { created: 1 }, rejected: [], notified: 1, error: null, rounds: 2, steps: [], checks: [], passed: {}, tokens: { prompt: 1, completion: 1 }, joined: { said: ['place:p1'], left: [], worth: {}, held: [] } },
}));

describe('a habit', () => {
  it('waits for its moment, and one that is off is not asked after', async () => {
    h.moments = {};
    h.habits = STOCK.map((x) => ({ ...x, on: x.id !== 'diary' }));
    expect(await run()).toMatchObject({ outcome: 'skipped' });
    expect(h.tried.map(([id]) => id)).toEqual(['settled', 'heading', 'home', 'week']);
    expect(h.thought).toBe(0);
  });
  it('asks no model when nothing bears on the moment', async () => {
    h.found = [];
    expect(await run()).toMatchObject({ outcome: 'ok' });
    expect(h.thought).toBe(0);
    expect(fired()).toMatchObject([{ habit: 'settled', key: 'spot:1', came: 'empty' }]);
  });
  it('asks anyway when he is far from home, or has said what to think about', async () => {
    h.found = [];
    h.moments = { settled: moment({ anyway: true }) };
    await run();
    expect(h.thought).toBe(1);
  });
  it('looks, writes down what came of it, and never names the place in the line others can read', async () => {
    const out = await run();
    expect(out.summary).not.toContain('Lakeside');
    expect(out).toMatchObject({ outcome: 'ok', details: { quota: { weeklyPct: 0.1 }, look: { groups: [{ came: 'note' }] } } });
    expect(fired()).toMatchObject([{ came: 'note', about: 'Lakeside', things: 1, rang: true }]);
    expect(h.saved).toMatchObject({ rang: ['2026-12-27'] });
  });
  it('is held back by the day’s limit', async () => {
    h.allowed = false;
    expect(await run()).toMatchObject({ outcome: 'skipped' });
    expect([h.thought, fired()[0].came]).toEqual([0, 'budget']);
  });
  it('is tried when he presses for it, even off, and once', async () => {
    h.habits = STOCK.map((x) => ({ ...x, on: false }));
    h.asked = 'home';
    h.moments = { home: moment({ key: '2026-12-27', about: 'Out since 09:00' }) };
    await run();
    expect(h.tried).toEqual([['home', true]]);
    expect([h.cleared, h.thought]).toEqual([1, 1]);
    // Pressing for it does not use up today's own.
    expect(fired()[0].key).toMatch(/^asked:/);
  });
  it('says so when there was nothing to look at', async () => {
    h.asked = 'diary';
    h.moments = {};
    await run();
    expect(fired()).toMatchObject([{ habit: 'diary', came: 'nowhere' }]);
    expect(h.cleared).toBe(1);
  });
  it('does not stop at one that cannot be read', async () => {
    const { momentOf } = await import('$lib/daydream/habits/habits.server');
    vi.mocked(momentOf).mockRejectedValueOnce(new Error('trail down'));
    h.moments = { home: moment() };
    expect(await run()).toMatchObject({ outcome: 'ok' });
    expect(h.thought).toBe(1);
  });
});
