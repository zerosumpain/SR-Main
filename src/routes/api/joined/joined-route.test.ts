import { beforeEach, describe, expect, it, vi } from 'vitest';

const m = vi.hoisted(() => ({ owner: vi.fn(), joined: vi.fn(), search: vi.fn() }));
vi.mock('$lib/server/owner', () => ({ isOwnerRequest: m.owner }));
vi.mock('$lib/daydream/joined/joined.server', () => ({ loadJoined: m.joined, loadJoinedState: async () => ({ judged: { secret: {} }, left: [{ title: 'x' }], last: null }), searchEverything: m.search }));
vi.mock('$lib/today/needs-state.server', () => ({ loadNeedsState: async () => ({ todos: [], later: { 'joined:b': '2999-01-01' } }) }));

import { GET } from './+server';

const get = (query = '') => (GET as unknown as (e: unknown) => Promise<Response>)({ url: new URL(`https://x.example/api/joined${query}`) });
const note = (id: string) => ({ id, title: id, summary: 's', next: null, stake: 'money', worth: 80, why: 'Because of the money.', parts: [{ stream: 'email', title: 'e', href: null, quiet: false }], createdAt: '2026-12-22T09:00:00Z', until: null, press: null });

beforeEach(() => {
  vi.clearAllMocks();
  m.owner.mockResolvedValue(true);
  m.joined.mockResolvedValue([note('a'), note('b')]);
  m.search.mockResolvedValue({ hits: [], missing: [] });
});

describe('/api/joined', () => {
  it('is the owner’s alone, and nothing is read for anyone else', async () => {
    m.owner.mockResolvedValue(false);
    await expect(get()).rejects.toMatchObject({ status: 403 });
    await expect(get('?q=lisbon')).rejects.toMatchObject({ status: 403 });
    expect(m.joined).not.toHaveBeenCalled();
    expect(m.search).not.toHaveBeenCalled();
  });
  it('sends the joins less what he has put off, what was left out, and not the ledger', async () => {
    const res = await get();
    expect(res.headers.get('cache-control')).toContain('no-store');
    const body = await res.json();
    expect(body.items.map((i: { id: string }) => i.id)).toEqual(['joined:a']);
    expect(body.left).toEqual([{ title: 'x' }]);
    expect(body).not.toHaveProperty('judged');
  });
  it('searches when asked to', async () => {
    await get('?q=lisbon');
    expect(m.search).toHaveBeenCalledWith('lisbon');
    expect(m.joined).not.toHaveBeenCalled();
  });
});
