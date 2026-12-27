import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * Watches holds the wish list, which names who a gift is for: the load and
 * every action refuse anyone but the owner before they read or write. Each half
 * of the load fails on its own. Every fixture is synthetic.
 */
const h = vi.hoisted(() => ({
  kind: 'owner',
  wishes: vi.fn(),
  monitors: vi.fn(),
  touched: vi.fn(),
}));
vi.mock('$lib/server/viewer', () => ({ viewerOf: async () => ({ kind: h.kind }) }));
vi.mock('$lib/home/presence/checked.server', () => ({ homeCheckFor: async () => null }));
vi.mock('$lib/monitors/monitors.server', () => ({ listMonitors: h.monitors }));
vi.mock('$lib/wishlist/page.server', () => ({ loadWishRows: h.wishes }));
vi.mock('$lib/wishlist/add.server', () => ({ addWish: h.touched, rereadWish: h.touched }));
vi.mock('$lib/wishlist/sweep.server', () => ({ checkItem: h.touched }));
vi.mock('$lib/wishlist/store.server', () => ({ deleteItem: h.touched, getItem: h.touched, saveItem: h.touched }));

const { load, actions } = await import('./+page.server');

const event = (form: Record<string, string> = {}) =>
  ({
    request: new Request('https://example.test/jkai/daydreams/watches', { method: 'POST', body: new URLSearchParams(form) }),
    setHeaders: () => {},
    depends: () => {},
  }) as never;

beforeEach(() => {
  vi.clearAllMocks();
  h.kind = 'owner';
  h.wishes.mockResolvedValue([]);
  h.monitors.mockResolvedValue([]);
  vi.spyOn(console, 'error').mockImplementation(() => {});
});

describe('/jkai/daydreams/watches', () => {
  it('refuses a member in the load, before anything is read', async () => {
    h.kind = 'member';
    await expect(load(event())).rejects.toMatchObject({ status: 403 });
    expect(h.wishes).not.toHaveBeenCalled();
    expect(h.monitors).not.toHaveBeenCalled();
  });

  it.each(['add', 'check', 'reread', 'status', 'remove'] as const)('refuses a member on %s', async (name) => {
    h.kind = 'member';
    const out = await actions[name](event({ id: 'w_1', ask: 'a kettle', status: 'bought' }));
    expect(out).toMatchObject({ status: 403 });
    expect(h.touched).not.toHaveBeenCalled();
  });

  it('lets each half fail on its own', async () => {
    h.wishes.mockRejectedValue(new Error('store down'));
    const data = (await load(event())) as { buy: { loadError: string | null }; watching: { loadError: string | null } };
    expect(data.buy.loadError).toBeTruthy();
    expect(data.watching.loadError).toBeNull();
  });

  it('does not buy something sent as a watch', async () => {
    const out = await actions.add(event({ ask: 'the term dates are posted', kind: 'other' }));
    expect(out).toMatchObject({ status: 400 });
    expect(h.touched).not.toHaveBeenCalled();
  });
});
