import { beforeEach, describe, expect, it, vi } from 'vitest';
import { tripTrace, fileTrace, type Trace } from '$lib/daydream/joined/traces';
import { NO_TALLY } from '$lib/daydream/joined/lift';
import { readJoinedState, type JoinedState } from '$lib/daydream/joined/judge';

const h = vi.hoisted(() => ({ traces: [] as unknown[], state: null as unknown, saved: null as unknown, asked: 0, labels: 0, result: {} as Record<string, unknown>, active: false, allowed: true, sits: false }));

vi.mock('$lib/server/models/settings', () => ({ getSetting: vi.fn(async () => null), setSetting: vi.fn(async () => {}), deleteSetting: vi.fn(async () => {}) }));
vi.mock('$lib/daydream/pace.server', () => ({ loadPace: vi.fn(async () => 1_800), sitsOut: vi.fn(async () => h.sits) }));
vi.mock('$lib/brain/ambitions.server', () => ({ activeNow: vi.fn(async () => []) }));
vi.mock('$lib/heartbeat/idle', () => ({ shouldWait: vi.fn(async () => h.active) }));
vi.mock('$lib/jkai/chat/activity', () => ({ listChatJobs: vi.fn(async () => []) }));
vi.mock('$lib/daydream/budget', () => ({
  quotaGuard: () => ({ check: async () => ({ allowed: h.allowed, reason: 'day spent', status: { plan: { depth: 'standard' } } }), begin: async () => {}, end: async () => ({ spent: 1 }) }),
}));
vi.mock('$lib/daydream/model', () => ({ resolveDaydreamModel: vi.fn(async () => ({ provider: 'codex', modelId: 'm' })) }));
vi.mock('$lib/daydream/joined/traces.server', () => ({ loadTraces: vi.fn(async () => ({ traces: h.traces, missing: [] })) }));
vi.mock('$lib/daydream/joined/joined.server', () => ({
  household: vi.fn(async () => ({ household: ['john'], owner: 'john' })), loadTally: vi.fn(async () => NO_TALLY),
  loadJoinedState: vi.fn(async () => h.state), loadVotes: vi.fn(async () => ({})), saveJoinedState: vi.fn(async (s: unknown) => { h.saved = s; }),
}));
vi.mock('$lib/daydream/joined/place-all.server', () => ({ placeAll: vi.fn(async (raw: unknown[], _who: unknown, _now: Date, opts: { ask: boolean }) => { if (opts.ask) h.labels++; return { traces: raw, graph: null, home: null, labels: { asked: 0, waiting: 0, error: null } }; }) }));
vi.mock('$lib/daydream/think/run', () => ({ runThink: vi.fn(async () => { h.asked++; return h.result; }) }));

import { daydreamJoined } from './daydream-joined';

const NOTES = { proposed: 0, created: 0, merged: 0, updated: 0, suppressed: 0, createdKeys: [] };
const lisbon: Trace[] = [
  tripTrace({ id: 't1', title: 'Lisbon', destination: 'Lisbon, Portugal', startDate: '2027-01-10', endDate: '2027-01-14', status: 'planned' }),
  fileTrace({ fileId: 'f1', name: 'Lisbon hotel.pdf', docType: 'booking', summary: 'Hotel in Lisbon', dates: [{ label: 'Check in', date: '2027-01-10' }], amounts: [{ label: 'Total', value: 412, currency: 'GBP' }], keyFacts: [{ label: 'Location', value: 'Lisbon' }], action: 'Pay the balance', at: '2026-12-20T09:00:00Z' }),
];
const run = () => daydreamJoined.run({ now: new Date('2026-12-25T12:00:00Z'), config: {}, action: { id: 'a' } } as never);
const saved = () => h.saved as JoinedState;

beforeEach(() => {
  Object.assign(h, { traces: lisbon, state: readJoinedState(null), saved: null, asked: 0, labels: 0, active: false, allowed: true, sits: false });
  h.result = { notes: NOTES, rejected: [], notified: 0, error: null, rounds: 1, joined: { said: [], left: [] } };
});

describe('looking once', () => {
  it('asks about a new group, and not again while nothing in it has changed', async () => {
    expect((await run()).outcome).toBe('ok');
    expect(h.asked).toBe(1);
    h.state = saved();
    expect(await run()).toMatchObject({ outcome: 'skipped' });
    expect(h.asked).toBe(1);
  });
  it('asks again when one of the things says something new', async () => {
    await run();
    h.state = saved();
    h.traces = [lisbon[0], { ...lisbon[1], text: `${lisbon[1].text} Now £520.` }];
    await run();
    expect(h.asked).toBe(2);
  });
  it('keeps the group for later when the model never answered', async () => {
    h.result = { ...h.result, error: 'timed out', rounds: 0 };
    expect((await run()).outcome).toBe('error');
    expect(saved().judged).toEqual({});
  });
  it('writes down what it left out', async () => {
    await run();
    expect(saved().left).toHaveLength(1);
    expect(saved().last).toMatchObject({ traces: 2, groups: 1 });
  });
  it('costs nothing with nothing to join, while he is here, or past the cap', async () => {
    h.traces = [lisbon[0]];
    expect((await run()).outcome).toBe('skipped');
    h.traces = lisbon;
    h.active = true;
    expect((await run()).outcome).toBe('skipped');
    h.active = false;
    h.allowed = false;
    h.labels = 0;
    expect((await run()).summary).toContain('budget');
    expect(h.asked).toBe(0);
    // Labelling asks a model too, so it stops with the rest.
    expect(h.labels).toBe(0);
  });
  it('keeps every reason it gave for one group, once each', async () => {
    h.result = { ...h.result, passed: { [`0#a`]: 'Already paid.', [`0#b`]: 'It is only a copy.', [`0#c`]: 'Already paid.' } };
    const { details } = (await run()) as unknown as { details: { look: { groups: Array<{ why?: string; ties?: string[]; relevance?: number; parts: Array<{ contexts?: string[] }> }> } } };
    expect(details.look.groups[0]).toMatchObject({ why: 'Already paid. It is only a copy.' });
    expect(details.look.groups[0].ties?.length).toBeGreaterThan(0);
    expect(details.look.groups[0].parts[0].contexts).toContain('Travel');
  });
});

describe('with an ambition on', () => {
  it('sits out every other wake, and reads nothing on it', async () => {
    h.sits = true;
    expect(await run()).toMatchObject({ outcome: 'skipped', summary: 'looked at half as often while you have an ambition on' });
    expect([h.asked, h.labels, h.saved]).toEqual([0, 0, null]);
  });
});
