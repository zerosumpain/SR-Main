import { beforeEach, describe, expect, it, vi } from 'vitest';

type Row = { item: { id: string }; rank: { score: number; points: object }; older: boolean; critical: boolean };
const row = (id: string, score: number, older = false): Row => ({ item: { id }, rank: { score, points: { recent: score, date: 0, ask: 0, stake: 0 } }, older, critical: false });
const h = vi.hoisted(() => ({
  rows: [] as Row[], file: [] as string[], repeats: new Map<string, string[]>(), marked: [] as Array<[string[], string]>, open: [] as unknown[], closed: 0, throws: false, allowed: true, wait: false, ahead: false, sits: false,
  drain: null as { items: Array<{ id: string }>; older: number } | null, result: {} as Record<string, unknown>,
}));

vi.mock('$lib/server/models/settings', () => ({ getSetting: vi.fn(async () => null) }));
vi.mock('$lib/daydream/pace.server', () => ({ loadPace: vi.fn(async () => 1_800), sitsOut: vi.fn(async () => h.sits) }));
vi.mock('$lib/heartbeat/idle', () => ({ shouldWait: vi.fn(async () => h.wait) }));
vi.mock('$lib/jkai/chat/activity', () => ({ listChatJobs: vi.fn(async () => []) }));
vi.mock('$lib/daydream/budget', () => ({
  aheadOfTheDay: () => h.ahead,
  quotaGuard: () => ({ check: async () => ({ allowed: h.allowed, reason: 'day spent', status: { plan: { depth: 'standard' } } }), begin: async () => {}, end: async () => ({ spent: 1 }) }),
}));
vi.mock('$lib/daydream/model', () => ({ resolveDaydreamModel: vi.fn(async () => ({ provider: 'codex', modelId: 'm' })) }));
vi.mock('$lib/daydream/mail-room', () => ({ itemText: (i: { id: string }) => `text ${i.id}` }));
vi.mock('$lib/daydream/mail-room.server', () => ({
  loadQueue: vi.fn(async () => ({ rows: h.rows, fresh: h.rows.filter((r) => !r.older).length, older: h.rows.filter((r) => r.older).length, file: h.file, repeats: h.repeats })),
  markConsidered: vi.fn(async (ids: string[], as: string) => { h.marked.push([ids, as]); }),
}));
vi.mock('$lib/daydream/looks.server', () => ({
  openLook: vi.fn(async (start: unknown) => { h.open.push(start); return { step: () => {}, close: async () => { h.closed++; } }; }),
  seatsOf: (c: { batch: number }) => c.batch,
}));
vi.mock('$lib/daydream/think/run', () => ({ runThink: vi.fn(async (o: { drain: typeof h.drain }) => { h.drain = o.drain; if (h.throws) throw new Error('gone'); return h.result; }) }));

import { daydreamMail } from './daydream-mail';

const run = (asked = false) => daydreamMail.run({ now: new Date('2026-12-25T12:00:00Z'), config: { batch: 3 }, action: { id: 'a' }, asked } as never);

beforeEach(() => {
  Object.assign(h, { rows: [row('old-due', 70, true), row('new', 55), row('new-2', 40), row('old', 4, true)], file: [], repeats: new Map(), marked: [], open: [], closed: 0, throws: false, drain: null, allowed: true, wait: false, ahead: false, sits: false });
  h.result = { rounds: 1, toolCalls: 1, toolFailures: 0, rejected: ['note "X": cites unissued cards C9'], drained: [], passed: {}, steps: [{ tool: 'diary', asked: '14', failed: false }], error: null, notes: { proposed: 0, created: 0, merged: 0, suppressed: 0 } };
});

describe('one ranked queue', () => {
  it('looks at the best of it, old and new together, and leaves the rest', async () => {
    const out = await run();
    expect(h.drain!.items.map((i) => i.id)).toEqual(['old-due', 'new', 'new-2']);
    expect(h.drain!.older).toBe(1);
    expect(h.marked).toEqual([[['old-due', 'new', 'new-2'], 'nothing']]);
    expect(out.summary).toContain('1 from the back catalogue, 1 to go');
  });
  it('keeps the whole look: what each scored, what just missed, what it read, and why', async () => {
    h.result = { ...h.result, drained: [{ thoughtId: 't1', itemIds: ['new'] }], passed: { 'old-due': 'Renewed on 3 December.' } };
    const { look, steps, passed } = (await run()).details as unknown as { look: import('$lib/daydream/looks').Look; steps?: unknown; passed?: unknown };
    expect(look).toMatchObject({ kind: 'mail', waiting: 4, missed: 4, steps: [{ tool: 'diary' }], refused: ['note "X": cites unissued cards C9'] });
    expect(look.items).toMatchObject([{ id: 'old-due', score: 70, older: true, came: 'passed', why: 'Renewed on 3 December.' }, { id: 'new', came: 'note', noteId: 't1' }, { id: 'new-2', came: 'passed' }]);
    expect(look.items[2].why).toBeUndefined();
    expect([steps, passed]).toEqual([undefined, undefined]);
  });
  it('shows what is on the table while it runs, and clears it however it ends', async () => {
    await run();
    expect(h.open).toMatchObject([{ kind: 'mail', items: [{ id: 'old-due', score: 70 }, { id: 'new' }, { id: 'new-2' }] }]);
    h.throws = true;
    expect(await run()).toMatchObject({ outcome: 'error' });
    expect(h.closed).toBe(2);
  });
  it('files the older ones on a matter with the newest, once that has been looked at', async () => {
    h.repeats = new Map([['new', ['n2', 'n3']], ['old', ['o2']]]);
    const { look } = (await run()).details as unknown as { look: import('$lib/daydream/looks').Look };
    expect(h.marked).toEqual([[['old-due', 'new', 'new-2'], 'nothing'], [['n2', 'n3'], 'aggregate']]);
    expect(look.items.map((i) => i.more)).toEqual([undefined, 2, undefined]);
  });
  it('keeps their places when the model never answered, or the budget is spent', async () => {
    h.result = { ...h.result, rounds: 0, error: 'down' };
    const out = await run();
    expect(out.summary).toContain('2 to go');
    expect((out.details as { look: { items: Array<{ came: string }> } }).look.items.every((i) => i.came === 'unread')).toBe(true);
    h.allowed = false;
    await run();
    expect(h.marked).toEqual([]);
  });
  it('leaves the back catalogue for later once the day is ahead of its share, and not when he pressed the button', async () => {
    h.ahead = true;
    await run();
    expect(h.drain!.items.map((i) => i.id)).toEqual(['new', 'new-2']);
    await run(true);
    expect(h.drain!.items.map((i) => i.id)).toEqual(['old-due', 'new', 'new-2']);
    h.rows = h.rows.filter((r) => r.older);
    h.drain = null;
    expect(await run()).toMatchObject({ outcome: 'skipped', summary: expect.stringContaining('2 older ones wait') });
    expect(h.drain).toBeNull();
  });
  it('waits while he is talking to jkai, and not when he pressed the button', async () => {
    h.wait = true;
    expect(await run()).toMatchObject({ outcome: 'skipped' });
    expect(await run(true)).toMatchObject({ outcome: 'ok' });
  });
  it('files what is not worth a look, and ends by itself', async () => {
    Object.assign(h, { rows: [], file: ['m1'] });
    expect(await run()).toMatchObject({ outcome: 'skipped', summary: 'nothing waiting · 1 filed without a look' });
    expect(h.marked).toEqual([[['m1'], 'aggregate']]);
  });
});

describe('with an ambition on', () => {
  it('takes only what has a date close on the wake it would sit out', async () => {
    h.sits = true;
    h.rows = [{ ...row('due', 70), critical: true }, row('new', 55)];
    const out = await run();
    expect(h.drain!.items.map((i) => i.id)).toEqual(['due']);
    expect(out.details).toMatchObject({ datedOnly: true });
  });
  it('reads nothing when nothing is pressing, and leaves it all queued', async () => {
    h.sits = true;
    const out = await run();
    expect(out).toMatchObject({ outcome: 'skipped', summary: 'looked at half as often while you have an ambition on' });
    expect([h.drain, h.marked]).toEqual([null, []]);
  });
  it('looks at all of it when he asks for a look', async () => {
    h.sits = true;
    const out = await run(true);
    expect(h.drain!.items).toHaveLength(3);
    expect(out.details).not.toHaveProperty('datedOnly');
  });
});
