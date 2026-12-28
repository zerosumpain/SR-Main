import { beforeEach, describe, expect, it, vi } from 'vitest';
import { readState, type HereState } from '$lib/daydream/here/here';
import { STOCK, type Fired } from '$lib/daydream/habits/habits';
import { chatTrace } from '$lib/daydream/joined/traces';

const h = vi.hoisted(() => ({
  at: null as unknown, found: [] as unknown[], trip: null as unknown, state: null as unknown, saved: null as unknown, told: null as unknown, think: {} as Record<string, unknown>, calls: [] as string[], allowed: true, on: null as unknown, habits: [] as unknown[], fired: [] as Fired[],
}));

vi.mock('$lib/server/models/settings', () => ({ getSetting: vi.fn(async () => h.on), setSetting: vi.fn(async () => {}), deleteSetting: vi.fn(async () => {}) }));
vi.mock('$lib/daydream/budget', () => ({
  quotaGuard: () => ({ check: async () => ({ allowed: h.allowed, reason: 'day spent', status: { plan: { depth: 'standard' } } }), begin: async () => {}, end: async () => ({ spent: 1 }) }),
}));
vi.mock('$lib/daydream/model', () => ({ resolveDaydreamModel: vi.fn(async () => ({ provider: 'codex', modelId: 'm' })) }));
vi.mock('$lib/daydream/looks.server', () => ({ openLook: vi.fn(async () => ({ step: () => {}, checking: () => {}, close: async () => {} })) }));
vi.mock('$lib/daydream/joined/joined.server', () => ({ loadVotes: vi.fn(async () => ({})) }));
vi.mock('$lib/daydream/here/here.server', () => ({
  THERE_POINTS: { recent: 0, date: 0, ask: 0, stake: 0, fit: 60 },
  loadHereState: vi.fn(async () => h.state), saveHereState: vi.fn(async (s: unknown) => { h.saved = s; }),
  whereHeIs: vi.fn(async () => h.at), whatHeHolds: vi.fn(async (at: object) => ({ ...at, shops: 3, found: h.found })), visitTo: vi.fn(async () => h.trip), partsOf: vi.fn(() => []),
  tellHim: vi.fn(async () => { h.calls.push('emails'); if (h.told instanceof Error) throw h.told; return h.told; }),
}));
vi.mock('$lib/daydream/habits/habits.server', () => ({
  loadHabits: vi.fn(async () => ({ habits: h.habits, fired: h.fired, asked: null })), noteFired: vi.fn(async (f: unknown) => { h.fired.push(f as Fired); }),
}));
vi.mock('$lib/daydream/think/run', () => ({ runThink: vi.fn(async () => { h.calls.push('visit'); return h.think; }) }));

import { daydreamHere } from './daydream-here';

const today = '2026-12-25';
const at = { place: { id: 'p1', name: 'Grandparents', kind: 'home', lat: 0, lon: 0, radiusM: 50 }, since: new Date('2026-12-25T13:50:00Z'), arriving: null, named: true };
const trip = { visit: { id: 'p1', name: 'Grandparents', kind: 'home', people: true, arriving: null, since: '13:50', days: [] }, found: [chatTrace({ id: 'c1', title: 'Easter cottage', opening: '', at: '2026-12-20T09:00:00Z' })] };
const told = { done: true, settled: ['e1'], opened: 1, notes: 1, rang: true, left: [], looked: [], tokens: { prompt: 1, completion: 1 } };
const think = { notes: { created: 1 }, rejected: [], notified: 1, error: null, rounds: 2, steps: [], checks: [], tokens: { prompt: 1, completion: 1 }, joined: { said: ['place:p1'], left: [], worth: {}, held: [] } };
const run = () => daydreamHere.run({ now: new Date('2026-12-25T14:00:00Z'), config: {}, action: { id: 'a' } } as never);
const saved = () => h.saved as HereState;

beforeEach(() => Object.assign(h, { at, found: [], trip: null, state: readState(null), saved: null, told, think, calls: [], allowed: true, on: null, habits: STOCK, fired: [] }));

describe('useful here', () => {
  it('does nothing while he is nowhere new, or daydreaming is off', async () => {
    h.at = null;
    expect(await run()).toMatchObject({ outcome: 'skipped' });
    h.at = at;
    h.on = false;
    expect(await run()).toMatchObject({ outcome: 'skipped' });
    expect(h.saved).toBeNull();
  });
  it('does only what his habits leave on, and writes down what came of it', async () => {
    h.habits = STOCK.map((x) => ({ ...x, on: false }));
    expect(await run()).toMatchObject({ outcome: 'skipped', summary: 'both of its habits are off' });
    h.habits = [...STOCK];
    h.trip = trip;
    await run();
    expect(h.fired).toMatchObject([{ habit: 'settled', came: 'note', about: 'Grandparents', rang: true }]);
    // The same stop, looked at already.
    expect(await run()).toMatchObject({ outcome: 'skipped' });
    expect(h.calls).toEqual(['visit']);
  });
  it('asks no model with nothing to ask about, and does not look again that day', async () => {
    expect(await run()).toMatchObject({ outcome: 'ok' });
    expect(h.calls).toEqual([]);
    expect(saved().looked.p1).toMatchObject({ day: today, done: true });
  });
  it('thinks about the visit, and never names the place in the line others can read', async () => {
    h.trip = trip;
    const out = await run();
    expect(h.calls).toEqual(['visit']);
    expect(out.summary).not.toContain('Grandparents');
    expect(out.summary).toContain('1 sent');
    expect(out.details).toMatchObject({ quota: { spent: 1 }, look: { groups: [{ came: 'note' }] } });
    expect(saved()).toMatchObject({ rang: [today], visited: { p1: today } });
  });
  it('says one thing a stop: a voucher that rang is enough', async () => {
    h.found = [{}];
    h.trip = trip;
    await run();
    expect(h.calls).toEqual(['emails']);
    expect(saved()).toMatchObject({ read: { e1: today }, visited: {} });
  });
  it('goes on to the visit when the emails held nothing', async () => {
    h.found = [{}];
    h.trip = trip;
    h.told = { ...told, notes: 0, rang: false };
    await run();
    expect(h.calls).toEqual(['emails', 'visit']);
  });
  it('keeps the place owed a look when the model did not answer', async () => {
    h.found = [{}];
    h.told = new Error('timed out');
    expect((await run()).outcome).toBe('error');
    expect(saved().looked.p1).toMatchObject({ done: false, tries: 1 });
    h.found = [];
    h.trip = trip;
    h.think = { ...think, error: 'timed out', rounds: 0, joined: undefined, notified: 0 };
    await run();
    expect(saved().visited).toEqual({});
  });
  it('waits when the day’s allowance is spent', async () => {
    h.trip = trip;
    h.allowed = false;
    expect((await run()).summary).toContain('budget');
    expect(h.calls).toEqual([]);
    expect(h.saved).toBeNull();
  });
});
