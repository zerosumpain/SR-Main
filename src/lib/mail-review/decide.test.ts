import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Finding } from './review';

const m = vi.hoisted(() => ({ list: [] as Finding[], write: vi.fn(), forget: vi.fn(), live: [] as { id: string }[] }));
vi.mock('$lib/db', () => ({ db: { select: () => ({ from: () => ({ where: () => ({ limit: async () => m.live }) }) }) } }));
vi.mock('$lib/jkai/memory/service.server', () => ({ writeMemory: m.write, forgetMemory: m.forget }));
vi.mock('./gmail.server', () => ({ reviewMail: { accounts: async () => [] } }));
vi.mock('./store.server', () => ({
  loadFindings: async () => structuredClone(m.list),
  updateFinding: async (id: string, change: (f: Finding) => void) => { const f = m.list.find((x) => x.id === id); if (f) change(f); return f ?? null; },
  updateRun: vi.fn(), startRun: vi.fn(), clearReview: vi.fn(),
}));
const { ACCEPT_AT_ONCE, acceptSuggested, sayNo, sayYes, undo } = await import('./decide.server');

const finding = (id: string, o: Partial<Finding> = {}): Finding => ({ id, theme: 'services', statement: `Says ${id}`, category: 'situations', about: 'me', time: 'now', tier: 'suggest', why: [], emails: 4, from: '2020-01-01', to: '2021-01-01', evidence: [], clash: null, state: 'waiting', memoryId: null, ...o });

beforeEach(() => {
  m.write.mockReset().mockImplementation(async (i: { content: string }) => ({ id: `mem:${i.content}` }));
  m.forget.mockReset();
  m.live = [{ id: 'x' }];
});

describe('his answers', () => {
  it('accepts together only what was suggested and was on his page', async () => {
    m.list = [finding('a'), finding('b', { tier: 'careful' }), finding('c', { tier: 'view' }), finding('d')];
    expect(await acceptSuggested(['a', 'b', 'c'])).toBe(0);
    expect(m.list.map((f) => f.state)).toEqual(['yes', 'waiting', 'waiting', 'waiting']);
    expect(m.write).toHaveBeenCalledTimes(1);
  });
  it('says how many are left of a long list', async () => {
    m.list = Array.from({ length: ACCEPT_AT_ONCE + 3 }, (_, i) => finding(`f${i}`));
    const ids = m.list.map((f) => f.id);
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
