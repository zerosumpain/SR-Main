import { describe, expect, it, vi } from 'vitest';

const h = vi.hoisted(() => ({ owner: true }));
vi.mock('$lib/server/owner', () => ({ isOwnerRequest: async () => h.owner }));

import { load } from './+page.server';

const go = async (query = '') => {
  try {
    await load({ url: new URL(`https://x.test/jkai/develop/backlog${query}`) } as never);
  } catch (e) {
    return (e as { location: string }).location;
  }
  return null;
};

describe('the old backlog address', () => {
  it('opens the idea a kept link names, or the list', async () => {
    h.owner = true;
    expect(await go('?item=rail-feed')).toBe('/releases/ideas/rail-feed');
    expect(await go()).toBe('/releases/ideas');
    // Never anywhere but an idea.
    expect(await go('?item=//evil.test')).toBe('/releases/ideas/%2F%2Fevil.test');
  });
  it('sends a member on, never to the ideas', async () => {
    h.owner = false;
    expect(await go('?item=rail-feed')).toBe('/jkai/develop');
  });
});
