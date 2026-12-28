import { beforeEach, describe, expect, it, vi } from 'vitest';

const h = vi.hoisted(() => ({ on: null as unknown, rows: [] as Array<Record<string, unknown>>, perDay: 3, begunToday: 0, came: {} as Record<string, string>, begun: [] as string[], looked: [] as string[], allowed: true, down: false }));
vi.mock('$lib/server/models/settings', () => ({ getSetting: vi.fn(async () => h.on), setSetting: vi.fn() }));
vi.mock('$lib/daydream/budget', () => ({ quotaGuard: () => ({ check: async () => ({ allowed: h.allowed, reason: 'day spent' }) }) }));
vi.mock('$lib/daydream/model', () => ({ resolveDaydreamModel: vi.fn(async () => ({ provider: 'codex', modelId: 'm' })) }));
vi.mock('$lib/daydream/proposals/proposals.server', () => ({
  loadLeads: async () => h.rows, toLead: (r: unknown) => r, loadPerDay: async () => h.perDay, begunSince: async () => ({ today: h.begunToday, finished: 0 }),
  lookIn: async (r: { id: string }) => { h.looked.push(r.id); return { came: h.came[r.id], rang: true }; },
  begin: async (r: { id: string }) => { if (h.down) throw new Error('connect ECONNREFUSED'); h.begun.push(r.id); },
}));
import { daydreamPropose } from './daydream-propose';

const now = new Date('2026-12-27T12:00:00Z');
const lead = (id: string, state?: string) => ({ id, kind: 'think_suggest', createdAt: new Date('2026-12-27T08:00:00Z'), settled: false, stale: false, went: 'tell', thinking: state ? { state, at: '2026-12-27T09:00:00Z' } : null });
const run = () => daydreamPropose.run({ now: now.getTime(), config: {}, action: { id: 'a' } } as never);
beforeEach(() => Object.assign(h, { on: null, rows: [], perDay: 3, begunToday: 0, came: {}, begun: [], looked: [], allowed: true, down: false }));

describe('thinking leads through', () => {
  it('hands over one at a time', async () => {
    h.rows = [lead('a'), lead('b', 'thinking')];
    h.came = { b: 'going' };
    expect(await run()).toMatchObject({ outcome: 'skipped' });
    expect(h.begun).toEqual([]);
    h.came = { b: 'ready' };
    expect((await run()).summary).toBe('1 proposal ready, sent · 1 begun, 1 of 3 today');
    expect(h.begun).toEqual(['a']);
  });
  it('stops at the day’s number, but for what he asked for', async () => {
    h.begunToday = 3;
    h.rows = [lead('a')];
    expect(await run()).toMatchObject({ outcome: 'skipped', summary: "the day's 3 are done" });
    h.rows = [lead('a'), lead('his', 'asked')];
    expect((await run()).summary).toBe('1 begun, as he asked');
    expect(h.begun).toEqual(['his']);
  });
  it('spends nothing when paused, when the allowance is gone, or with none a day', async () => {
    h.rows = [lead('a')];
    h.allowed = false;
    expect((await run()).summary).toContain('budget: day spent');
    Object.assign(h, { allowed: true, perDay: 0 });
    expect(await run()).toMatchObject({ outcome: 'skipped' });
    Object.assign(h, { perDay: 3, on: false });
    expect((await run()).summary).toBe('daydreaming disabled');
    expect(h.begun).toEqual([]);
  });
  it('says so when the engine cannot be reached', async () => {
    h.rows = [lead('a')];
    h.down = true;
    expect(await run()).toMatchObject({ outcome: 'error', summary: 'connect ECONNREFUSED' });
  });
});
