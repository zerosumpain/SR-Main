import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('$env/dynamic/private', () => ({ env: { CLAUDE_CHANGELOG_SECRET: 'a-test-secret', NODE_ENV: 'production' } }));
const q = vi.hoisted(() => ({ loadQueue: vi.fn(), queueItem: vi.fn(), moveItem: vi.fn() }));
vi.mock('$lib/site-review/queue.server', () => q);

import { POST } from './+server';

const call = (body: unknown, auth?: string) => POST({ request: new Request('http://x/api/site-queue', { method: 'POST', headers: auth ? { authorization: `Bearer ${auth}` } : {}, body: JSON.stringify(body) }) } as never) as Promise<Response>;

beforeEach(() => {
  for (const f of Object.values(q)) f.mockReset();
});

describe('the queue’s door', () => {
  it.each([undefined, 'wrong'])('reads nothing for a caller without the credential (%s)', async (auth) => {
    expect((await call({ action: 'list' }, auth)).status).toBe(401);
    expect(q.loadQueue).not.toHaveBeenCalled();
  });
  it('lists, moves, and passes a refusal on in words', async () => {
    q.loadQueue.mockResolvedValue([{ slug: 'a' }]);
    expect(await (await call({ action: 'list' }, 'a-test-secret')).json()).toEqual({ items: [{ slug: 'a' }] });
    q.moveItem.mockResolvedValue({ ok: false, reason: 'No jump.' });
    const r = await call({ action: 'move', slug: 'a', state: 'live' }, 'a-test-secret');
    expect([r.status, await r.json()]).toEqual([409, { error: 'No jump.' }]);
  });
  it('knows no other state or action, so it cannot accept anything', async () => {
    expect((await call({ action: 'move', slug: 'a', state: 'accepted' }, 'a-test-secret')).status).toBe(400);
    expect((await call({ action: 'accept', slug: 'a' }, 'a-test-secret')).status).toBe(400);
    expect(q.moveItem).not.toHaveBeenCalled();
  });
});
