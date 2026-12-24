import { beforeEach, describe, expect, it, vi } from 'vitest';

const m = vi.hoisted(() => ({ requireOwnerAction: vi.fn(), answerItem: vi.fn() }));
vi.mock('$lib/server/owner-action', () => ({ requireOwnerAction: m.requireOwnerAction }));
vi.mock('$lib/site-review/queue.server', () => ({ answerItem: m.answerItem }));

import { POST } from './+server';

const call = (body: unknown) => POST({ request: new Request('http://x/', { method: 'POST', body: JSON.stringify(body) }) } as never) as Promise<Response>;

beforeEach(() => {
  m.requireOwnerAction.mockReset().mockResolvedValue('owner@example.com');
  m.answerItem.mockReset().mockResolvedValue({ ok: true });
});

describe('his answer to something ready to test', () => {
  it('is his alone', async () => {
    m.requireOwnerAction.mockRejectedValue({ status: 401 });
    await expect(call({ slug: 'a', good: true })).rejects.toMatchObject({ status: 401 });
    expect(m.answerItem).not.toHaveBeenCalled();
  });
  it('passes a no on with its reason', async () => {
    expect((await call({ slug: 'a', good: false, why: 'Wrong shop' })).status).toBe(200);
    expect(m.answerItem).toHaveBeenCalledWith('a', { good: false, why: 'Wrong shop' });
  });
  it('needs a plain yes or no, and says why it was refused', async () => {
    expect((await call({ slug: 'a', good: 'yes' })).status).toBe(400);
    m.answerItem.mockResolvedValue({ ok: false, reason: 'Nothing to answer yet.' });
    const r = await call({ slug: 'a', good: true });
    expect([r.status, await r.json()]).toEqual([409, { ok: false, error: 'Nothing to answer yet.' }]);
  });
});
