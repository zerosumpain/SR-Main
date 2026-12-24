import { beforeEach, describe, expect, it, vi } from 'vitest';

const m = vi.hoisted(() => ({ owner: vi.fn(), action: vi.fn(), load: vi.fn(), add: vi.fn(), answer: vi.fn() }));
vi.mock('$lib/server/owner', () => ({ isOwnerRequest: m.owner }));
vi.mock('$lib/server/owner-action', () => ({ requireOwnerAction: m.action }));
vi.mock('$lib/today/waiting.server', () => ({ loadNeeds: m.load, addToList: m.add, answerWaiting: m.answer }));

import { GET, POST } from './+server';

const event = (body?: unknown) => ({ url: new URL('https://x.example/api/needs'), request: new Request('https://x.example/api/needs', body === undefined ? {} : { method: 'POST', body: JSON.stringify(body) }) });
const get = () => (GET as unknown as (e: unknown) => Promise<Response>)(event());
const post = (body: unknown) => (POST as unknown as (e: unknown) => Promise<Response>)(event(body));

beforeEach(() => {
  vi.clearAllMocks();
  m.owner.mockResolvedValue(true);
  m.load.mockResolvedValue({ count: 0, items: [] });
  for (const f of [m.add, m.answer]) f.mockResolvedValue({ status: 200, body: { ok: true, message: 'Done.', item: null } });
});

describe('/api/needs', () => {
  it('is the owner’s alone, to read and to answer', async () => {
    m.owner.mockResolvedValue(false);
    await expect(get()).rejects.toMatchObject({ status: 403 });
    expect(m.load).not.toHaveBeenCalled();
    m.action.mockRejectedValueOnce(Object.assign(new Error('no'), { status: 403 }));
    await expect(post({ id: 'mail:a', op: 'done' })).rejects.toMatchObject({ status: 403 });
    expect(m.answer).not.toHaveBeenCalled();
  });
  it('is never kept by a cache on the way', async () => {
    expect((await get()).headers.get('cache-control')).toContain('no-store');
  });
  it('passes on an answer and a to-do, and turns away what is neither', async () => {
    expect((await post({ id: 'mail:a', op: 'snooze', text: '2027-01-04' })).status).toBe(200);
    expect(m.answer).toHaveBeenCalledWith({ id: 'mail:a', op: 'snooze', text: '2027-01-04', version: null });
    expect((await post({ add: { text: ' Ring Sam ', due: '2027-01-04' } })).status).toBe(200);
    expect(m.add).toHaveBeenCalledWith({ text: 'Ring Sam', due: '2027-01-04' });
    for (const bad of [null, {}, { id: 'a b', op: 'done' }, { id: 'mail:a', op: 'DROP' }, { add: { text: '' } }, { add: { text: 'x', due: 'Friday' } }]) expect((await post(bad)).status, JSON.stringify(bad)).toBe(400);
  });
});
