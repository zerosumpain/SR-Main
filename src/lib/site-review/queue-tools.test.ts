import { beforeEach, describe, expect, it, vi } from 'vitest';

// What chat hands the queue, and who may. The lane itself (token and session) is
// pinned in principal-enforcement.test.ts and the invoke route's tests.
const h = vi.hoisted(() => ({ askFor: vi.fn(), loadQueue: vi.fn() }));
vi.mock('./queue.server', () => ({
  askFor: h.askFor,
  loadQueue: h.loadQueue,
  placeAnAsk: async () => ({ handoff: { repo: 'SR-Health' }, ahead: 2 }),
}));

const { tools } = await import('$lib/tools/registry-internal');
await import('./queue-tools');
const tool = (name: string) => tools.find((t) => t.name === name)!;
const session = { principalId: 'owner', via: 'session' as const, attended: true, jobId: 'j' };
const ctx = { emit: () => {}, conversationId: 'c', principal: session } as never;
const as = (over: object, more = {}) => ({ emit: () => {}, principal: { ...session, ...over }, ...more }) as never;

beforeEach(() => {
  h.askFor.mockReset().mockResolvedValue({ ok: true, slug: 'add-x', title: 'Add X', repo: 'SR-Health', ahead: 2, already: false });
  h.loadQueue.mockReset().mockResolvedValue([]);
});

describe('asking for a change in a chat', () => {
  it('puts his words in the queue and says where they will turn up', async () => {
    const r = await tool('develop_commission').handler({ outcome: ' Add X to sleep ', criteria: ['It shows', 3, ''] }, ctx);
    expect(h.askFor).toHaveBeenCalledWith({ text: 'Add X to sleep', criteria: ['It shows'], from: 'in a chat with jkai' });
    expect(r).toMatchObject({ success: true, data: { repository: 'SR-Health', href: '/releases/work' } });
    expect((r.data as { note: string }).note).toContain('behind 2 others');
  });
  it.each([
    ['a member', { emit: () => {}, principalId: 'u_kid', principal: session } as never],
    ['nobody', { emit: () => {} } as never],
    ['a background run', as({ attended: false })],
    ['WhatsApp', as({ via: 'whatsapp' })],
    ['a phone without Face ID', as({ via: 'device' })],
  ])('is refused to %s', async (_who, who) => {
    expect((await tool('develop_commission').handler({ outcome: 'Add X to sleep' }, who)).success).toBe(false);
    expect(h.askFor).not.toHaveBeenCalled();
  });
  it('is taken from a phone that has just shown his face', async () => {
    expect((await tool('develop_commission').handler({ outcome: 'Add X to sleep' }, as({ via: 'device' }, { presenceVerified: true }))).success).toBe(true);
  });
  it('has a card first, and none for an ask that says nothing', async () => {
    const r = await tool('develop_quote').handler({ outcome: 'Add X to sleep' }, ctx);
    expect(r).toMatchObject({ success: true, data: { refusal: null } });
    expect((r.data as { card: string }).card.split('\n')[0]).toBe('Ask Claude Code for: Add X to sleep');
    expect((await tool('develop_quote').handler({}, ctx)).data).toMatchObject({ refusal: expect.stringMatching(/Say what/) });
  });
  it('watches no build: there is none to watch', () => expect(tool('develop_commission').producesLongRunningTask).toBeUndefined());
});
