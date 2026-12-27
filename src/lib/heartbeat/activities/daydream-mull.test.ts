import { beforeEach, describe, expect, it, vi } from 'vitest';

const h = vi.hoisted(() => ({ on: null as unknown, allowed: true, post: vi.fn() }));
vi.mock('$lib/server/models/settings', () => ({ getSetting: vi.fn(async () => h.on) }));
vi.mock('$lib/daydream/budget', () => ({ quotaGuard: () => ({ check: async () => ({ allowed: h.allowed, reason: 'day spent' }) }) }));
vi.mock('$lib/daydream/model', () => ({ resolveDaydreamModel: vi.fn(async () => ({ provider: 'codex', modelId: 'm' })) }));
vi.mock('$lib/server/extracted-app', () => ({ postToExtracted: h.post }));
import { daydreamMull } from './daydream-mull';

const run = () => daydreamMull.run({ now: Date.now(), config: {}, action: { id: 'a' } } as never);
beforeEach(() => { Object.assign(h, { on: null, allowed: true }); h.post.mockReset().mockResolvedValue({ began: true, what: 'HIS QUESTION' }); });

describe('another look at his questions', () => {
  it('asks for one, and does not repeat the question in the pulse', async () => {
    const r = await run();
    expect(h.post).toHaveBeenCalledWith('jkai-core', '/api/jkai/service/think', { mull: true }, expect.anything());
    expect(r.outcome).toBe('ok');
    expect(JSON.stringify(r)).not.toContain('HIS QUESTION');
  });
  it('says why not', async () => {
    h.post.mockResolvedValue({ began: false, what: 'nothing left open' });
    expect(await run()).toMatchObject({ outcome: 'skipped', summary: 'nothing left open' });
  });
  it('asks for nothing when paused or out of allowance', async () => {
    h.allowed = false;
    expect((await run()).summary).toBe('budget: day spent');
    Object.assign(h, { allowed: true, on: false });
    expect((await run()).summary).toBe('daydreaming disabled');
    expect(h.post).not.toHaveBeenCalled();
  });
  it('says when Core cannot be reached', async () => {
    h.post.mockRejectedValue(new Error('connect ECONNREFUSED'));
    expect(await run()).toMatchObject({ outcome: 'error', summary: 'connect ECONNREFUSED' });
  });
});
