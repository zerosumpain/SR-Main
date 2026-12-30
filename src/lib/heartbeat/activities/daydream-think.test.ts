import { beforeEach, describe, expect, it, vi } from 'vitest';

const h = vi.hoisted(() => ({ live: [] as string[], last: null as Date | null, asked: 0, chased: 0, active: false, aims: [] as object[], due: null as null | { id: string }, dues: 0, looked: [] as string[], skips: false }));

vi.mock('$lib/daydream/think/notes.server', () => ({ lastThinkAt: vi.fn(async () => h.last) }));
vi.mock('$lib/brain/ambitions.server', () => ({ activeNow: vi.fn(async () => h.aims), dueAmbition: vi.fn(async () => { h.dues++; return h.due; }) }));
vi.mock('$lib/brain/look.server', () => ({
  lookAt: vi.fn(async (a: { id: string }, _now: Date, o: { onStart?: () => void }) => {
    h.looked.push(a.id);
    if (!h.skips) o.onStart?.();
    return h.skips ? { looked: false, said: 'Rested', weighed: 0 } : { looked: true, said: 'Nothing new', weighed: 10 };
  }),
}));
vi.mock('$lib/daydream/act/track.server', () => ({ reportFinishedTrackers: vi.fn(async () => 0) }));
vi.mock('$lib/daydream/act/loops.server', () => ({
  chaseOpenLoops: vi.fn(async () => ({ chased: ++h.chased, due: 1 })),
  sendWeeklyDigest: vi.fn(async () => false),
}));
vi.mock('$lib/server/models/settings', () => ({ getSetting: vi.fn(async () => null) }));
vi.mock('$lib/heartbeat/idle', () => ({ isUserActive: vi.fn(async () => h.active) }));
vi.mock('$lib/jkai/chat/activity', () => ({ listChatJobs: vi.fn(async () => []) }));
vi.mock('$lib/daydream/looks.server', () => ({ openLook: vi.fn(async (l: { question?: string }) => { h.live.push(`open ${l.question}`); return { step: () => {}, close: async () => void h.live.push('close') }; }) }));
vi.mock('$lib/daydream/budget', () => ({
  quotaGuard: () => ({ check: async () => ({ allowed: true, status: { plan: { depth: 'standard' } } }), begin: async () => {}, end: async () => ({}) }),
}));
vi.mock('$lib/daydream/model', () => ({ resolveDaydreamModel: vi.fn(async () => ({ provider: 'codex', modelId: 'm' })) }));
vi.mock('$lib/daydream/think/run', () => ({
  MAX_ROUNDS: 6,
  runThink: vi.fn(async () => {
    h.asked++;
    return { channel: 'home', outcome: 'efficiency', toolCalls: 1, toolFailures: 0, notes: { proposed: 0, created: 0, merged: 0, updated: 0, suppressed: 0, createdKeys: [] }, rejected: [], notified: 0, acted: 0, quiet: 0, untold: 0, subjects: { folded: 0, revised: 0 }, error: null, skipped: null, focus: null };
  }),
}));

import { daydreamThink } from './daydream-think';

const run = (iso: string) => daydreamThink.run({ now: new Date(iso), config: {} } as never);

beforeEach(() => {
  h.last = null;
  h.live = [];
  h.asked = 0;
  h.chased = 0;
  h.active = false;
  h.due = null;
  h.aims = [];
  h.dues = 0;
  h.looked = [];
  h.skips = false;
});

describe('one question a slot', () => {
  it('asks when this slot has had none', async () => {
    h.last = new Date('2026-12-23T11:59:00Z');
    expect((await run('2026-12-23T12:01:00Z')).outcome).toBe('ok');
    expect(h.asked).toBe(1);
  });

  it('shows its question while it runs, and takes it down after', async () => {
    await run('2026-12-23T12:01:00Z');
    expect(h.live).toHaveLength(2);
    expect(h.live[0]).toMatch(/^open .+ · .+/);
    expect(h.live[1]).toBe('close');
  });

  it('rests once the slot has had its question, and says when the next is', async () => {
    h.last = new Date('2026-12-23T12:10:00Z');
    const out = await run('2026-12-23T15:55:00Z');
    expect(out).toMatchObject({ outcome: 'skipped' });
    expect(out.summary).toContain('next from 16:00');
    expect(h.asked).toBe(0);
  });

  it('still chases open notes while it rests', async () => {
    h.last = new Date('2026-12-23T12:10:00Z');
    await run('2026-12-23T12:55:00Z');
    expect(h.chased).toBe(1);
  });

  it('keeps the slot open when he is busy, so a later wake can use it', async () => {
    h.active = true;
    expect((await run('2026-12-23T12:01:00Z')).summary).toContain('owner active');
    h.active = false;
    expect((await run('2026-12-23T12:46:00Z')).outcome).toBe('ok');
  });
});

describe('a slot for an ambition', () => {
  // With four-hour slots counted from the start of 1970, one of this day's is the open one.
  const slot = (iso: string) => Math.floor(Date.parse(iso) / (4 * 3_600_000)) % 5;
  const times = ['00', '04', '08', '12', '16'].map((h) => `2026-12-23T${h}:01:00Z`);
  const theirs = times.find((t) => slot(t) !== 4)!;

  it('asks its question in every slot when no ambition is on', async () => {
    h.due = { id: 'a1' };
    for (const t of times) await run(t);
    expect([h.asked, h.dues, h.looked]).toEqual([5, 0, []]);
  });

  it('gives four in five to the one that is due, and keeps the fifth open', async () => {
    h.aims = [{}];
    h.due = { id: 'a1' };
    expect(await run(theirs)).toMatchObject({ outcome: 'ok', details: { ambition: 'a1' } });
    for (const t of times.filter((x) => x !== theirs)) await run(t);
    expect([h.looked.length, h.asked]).toEqual([4, 1]);
  });

  it('shows that it is looking, without saying at what', async () => {
    h.aims = [{}];
    h.due = { id: 'a1' };
    await run(theirs);
    expect(h.live).toEqual(['open One of your ambitions', 'close']);
  });

  it('leaves the slot empty and says so when none is due', async () => {
    h.aims = [{}];
    const out = await run(theirs);
    expect(out).toMatchObject({ outcome: 'skipped' });
    expect(out.summary).toContain('none is due');
    expect([h.asked, h.chased]).toEqual([0, 1]);
  });

  it('asks nothing else when the look did not happen', async () => {
    h.aims = [{}];
    h.due = { id: 'a1' };
    h.skips = true;
    expect(await run(theirs)).toMatchObject({ outcome: 'skipped' });
    expect(h.asked).toBe(0);
  });
});
