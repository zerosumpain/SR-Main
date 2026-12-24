import { beforeEach, describe, expect, it, vi } from 'vitest';

const m = vi.hoisted(() => ({ requireOwnerAction: vi.fn(), askFor: vi.fn() }));
vi.mock('$lib/server/owner-action', () => ({ requireOwnerAction: m.requireOwnerAction }));
vi.mock('$lib/site-review/queue.server', () => ({ askFor: m.askFor }));

import { POST } from './+server';

const call = async (body: unknown) => {
  const r = (await POST({ request: new Request('http://x/', { method: 'POST', body: JSON.stringify(body) }) } as never)) as Response;
  return [r.status, await r.json()];
};

beforeEach(() => {
  m.requireOwnerAction.mockReset().mockResolvedValue('owner@example.com');
  m.askFor.mockReset().mockResolvedValue({ ok: true, repo: 'SR-Main', ahead: 0, already: false });
});

describe('asking for a change on the site', () => {
  it('is his alone', async () => {
    m.requireOwnerAction.mockRejectedValue({ status: 401 });
    await expect(call({ text: 'Bigger text' })).rejects.toMatchObject({ status: 401 });
    expect(m.askFor).not.toHaveBeenCalled();
  });
  it('says where it is in line, or that it is there already', async () => {
    expect(await call({ text: 'Bigger text' })).toEqual([200, { ok: true, message: 'In line for SR-Main, next.' }]);
    m.askFor.mockResolvedValue({ ok: true, repo: 'SR-Main', ahead: 0, already: true });
    expect((await call({ text: 'Bigger text' }))[1].message).toMatch(/already/);
  });
  it('repeats a refusal, and hides an error', async () => {
    m.askFor.mockResolvedValue({ ok: false, reason: 'Say what you want changed.' });
    expect(await call({})).toEqual([400, { ok: false, error: 'Say what you want changed.' }]);
    m.askFor.mockRejectedValue(new Error('connect ECONNREFUSED'));
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const [status, body] = await call({ text: 'Bigger text' });
    expect([status, body.error]).toEqual([500, 'It could not be saved. Your words are still in the box.']);
  });
});
