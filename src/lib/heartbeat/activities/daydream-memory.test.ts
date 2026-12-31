import { beforeEach, describe, expect, it, vi } from 'vitest';

const h = vi.hoisted(() => ({ on: null as unknown, allowed: true, post: vi.fn(), consolidate: vi.fn() }));
vi.mock('$lib/server/models/settings', () => ({ getSetting: vi.fn(async () => h.on) }));
vi.mock('$lib/daydream/budget', () => ({ quotaGuard: () => ({ check: async () => ({ allowed: h.allowed, reason: 'day spent' }), begin: async () => {}, end: async () => null }) }));
vi.mock('$lib/daydream/model', () => ({ resolveDaydreamModel: vi.fn(async () => ({ provider: 'codex', modelId: 'm' })) }));
vi.mock('$lib/daydream/memory-consolidation.server', () => ({ runMemoryConsolidation: h.consolidate }));
vi.mock('$lib/server/extracted-app', () => ({ postToExtracted: h.post }));
import { daydreamMemory } from './daydream-memory';

const run = () => daydreamMemory.run({ now: Date.now(), config: {}, action: { id: 'a' } } as never);
beforeEach(() => {
  Object.assign(h, { on: null, allowed: true });
  h.post.mockReset().mockResolvedValue({ threads: 3, saved: 2, failed: 0 });
  h.consolidate.mockReset().mockResolvedValue({ status: 'completed', memoriesReviewed: 0 });
});

describe('the end of the day', () => {
  it('learns from the chats before it goes over the memories', async () => {
    const r = await run();
    expect(h.post).toHaveBeenCalledWith('jkai-core', '/api/jkai/service/think', { learn: true }, expect.anything());
    expect(h.post.mock.invocationCallOrder[0]).toBeLessThan(h.consolidate.mock.invocationCallOrder[0]);
    expect(r).toMatchObject({ outcome: 'ok', summary: 'no new memories to consolidate · 2 new from 3 chats' });
  });
  it('goes on without them when they cannot be read', async () => {
    h.post.mockRejectedValue(new Error('connect ECONNREFUSED'));
    expect((await run()).summary).toContain('the chats could not be read');
    expect(h.consolidate).toHaveBeenCalledOnce();
  });
  it('asks for nothing when paused or out of allowance', async () => {
    h.allowed = false;
    await run();
    Object.assign(h, { allowed: true, on: false });
    await run();
    expect(h.post).not.toHaveBeenCalled();
  });
});
