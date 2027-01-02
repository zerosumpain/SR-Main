import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Finding } from './review';

const m = vi.hoisted(() => ({ list: [] as Finding[], write: vi.fn(), forget: vi.fn(), live: [] as { id: string }[], run: {} as Record<string, unknown> }));
vi.mock('$lib/db', () => ({ db: { select: () => ({ from: () => ({ where: () => ({ limit: async () => m.live }) }) }) } }));
vi.mock('$lib/jkai/memory/service.server', () => ({ writeMemory: m.write, forgetMemory: m.forget }));
vi.mock('./gmail.server', () => ({ reviewMail: { accounts: async () => [] } }));
vi.mock('./model.server', () => ({ modelChoices: async () => [{ id: 'on', name: 'On', off: null }, { id: 'off', name: 'Off', off: 'needs a key' }] }));
vi.mock('./store.server', () => ({
  loadFindings: async () => structuredClone(m.list),
  updateFinding: async (id: string, change: (f: Finding) => void) => { const f = m.list.find((x) => x.id === id); if (f) change(f); return f ?? null; },
  updateRun: async (_id: string, change: (r: object) => void | false) => { change(m.run); return m.run; }, startRun: vi.fn(), clearReview: vi.fn(),
}));
const { ACCEPT_AT_ONCE, acceptSuggested, changeModel, finishEarly, keepReading, startReading, startSearch, sayNo, sayYes, undo } = await import('./decide.server');

const finding = (id: string, o: Partial<Finding> = {}): Finding => ({ id, theme: 'services', statement: `Says ${id}`, category: 'situations', about: 'me', time: 'now', tier: 'suggest', why: [], emails: 4, from: '2020-01-01', to: '2021-01-01', evidence: [], clash: null, state: 'waiting', memoryId: null, ...o });

beforeEach(() => {
  m.write.mockReset().mockImplementation(async (i: { content: string }) => ({ id: `mem:${i.content}` }));
  m.forget.mockReset();
  m.live = [{ id: 'x' }];
});

describe('the model he picks', () => {
  it('has to be one he can use', async () => {
    m.run = { phase: 'counted' };
    await expect(startReading('r', 5, 'off')).rejects.toThrow('needs a key');
    await expect(startReading('r', 5, 'made-up')).rejects.toThrow('from the list');
    expect(m.run.phase).toBe('counted');
    await startReading('r', 5, 'on');
    expect(m.run).toMatchObject({ phase: 'reading', choice: 'on', capUsd: 5 });
  });
  it('can change part way, which also stops it waiting', async () => {
    m.run = { phase: 'reading', choice: 'x', waiting: 'full', failures: 4 };
    await changeModel('r', 'on');
    expect(m.run).toMatchObject({ choice: 'on', waiting: null, failures: 0 });
  });
});

describe('stopping and carrying on', () => {
  it('keeps the place, and goes back to it', async () => {
    const at = { a: 0, lane: 'mail', month: '2024-03', ids: ['a', 'b'], done: 1 };
    m.run = { phase: 'reading', at: { ...at }, read: 9, passed: 1, unread: 0 };
    await finishEarly('r');
    expect(m.run).toMatchObject({ phase: 'finding', at });
    m.run.phase = 'ready';
    await keepReading('r', 8, 'on');
    expect(m.run).toMatchObject({ phase: 'reading', at, capUsd: 8, wroteAt: 10 });
  });
  it('writes up first when it was stopped half way through that', async () => {
    m.run = { phase: 'finding', read: 9, passed: 1, unread: 0 };
    await keepReading('r', 8, 'on');
    expect(m.run).toMatchObject({ phase: 'finding', interim: true });
  });
  it('takes one search at a time, and only once there is a review', async () => {
    m.run = { phase: 'ready' };
    await startSearch('r', ' cars we have owned ');
    expect(m.run).toMatchObject({ phase: 'ready', search: { words: 'cars we have owned', queries: null } });
    await expect(startSearch('r', 'villas')).rejects.toThrow('already going');
    m.run = { phase: 'counted' };
    await expect(startSearch('r', 'villas')).rejects.toThrow('Start the review');
  });
  it('says so when there is nothing older', async () => {
    m.run = { phase: 'ready', readAll: true };
    await expect(keepReading('r', 8, 'on')).rejects.toThrow('no older email');
    expect(m.run.phase).toBe('ready');
  });
});

describe('his answers', () => {
  const seen = (id: string) => ({ id, statement: `Says ${id}` });
  it('does not accept words that changed after he saw them', async () => {
    m.list = [finding('a', { statement: 'Says something new' })];
    await acceptSuggested([seen('a')]);
    expect(m.write).not.toHaveBeenCalled();
  });
  it('accepts together only what was suggested and was on his page', async () => {
    m.list = [finding('a'), finding('b', { tier: 'careful' }), finding('c', { tier: 'view' }), finding('d')];
    expect(await acceptSuggested(['a', 'b', 'c'].map(seen))).toBe(0);
    expect(m.list.map((f) => f.state)).toEqual(['yes', 'waiting', 'waiting', 'waiting']);
    expect(m.write).toHaveBeenCalledTimes(1);
  });
  it('says how many are left of a long list', async () => {
    m.list = Array.from({ length: ACCEPT_AT_ONCE + 3 }, (_, i) => finding(`f${i}`));
    const ids = m.list.map((f) => seen(f.id));
    expect(await acceptSuggested(ids)).toBe(3);
    expect(await acceptSuggested(ids)).toBe(0);
  });
  it('remembers his own words, as something he stated', async () => {
    m.list = [finding('a', { tier: 'careful', about: 'Sam' })];
    await sayYes('a', 'Sam likes football.', false);
    expect(m.write.mock.calls[0][0]).toMatchObject({ content: 'Sam likes football.', replacesId: null, provenance: { origin: 'user', assertion: 'stated', sourceId: 'mail-review:a', subject: 'Sam' } });
    await expect(sayNo('a')).rejects.toThrow('Undo it first');
  });
  it('forgets on undo, but never one that replaced an older memory', async () => {
    m.list = [finding('a', { state: 'yes', memoryId: 'x' }), finding('b', { state: 'yes', memoryId: 'y', replaced: true })];
    await undo('a');
    expect(m.forget).toHaveBeenCalledWith('x');
    expect(m.list[0]).toMatchObject({ state: 'waiting', memoryId: null });
    await expect(undo('b')).rejects.toThrow('older memory');
    expect(m.forget).toHaveBeenCalledTimes(1);
  });
});
