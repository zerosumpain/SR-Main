import { beforeEach, describe, expect, it, vi } from 'vitest';

const answer = vi.hoisted(() => ({ owner: true }));
vi.mock('$lib/db', () => ({ db: { select: () => ({ from: async () => [] }) } }));
vi.mock('$lib/blog', () => ({ getAllPosts: async () => [{ slug: 'a', title: 'A' }] }));
vi.mock('$lib/umami/client', () => {
  const ok = (who?: string) => !who || answer.owner;
  return {
    getUmami: () => ({
      getSiteStats: async (_: number, who?: string) => (ok(who) ? { pageviews: who ? 40 : 100, visitors: who ? 1 : 9 } : null),
      getSiteDaily: async (_: number, who?: string) => (ok(who) ? [] : null),
      getTopPaths: async (_: number, __: number, who?: string) => (ok(who) ? [{ path: '/blog/a', views: who ? 4 : 10 }] : null),
      getRecentVisitors: async (_: number, who?: string) => (ok(who) ? (who ? 1 : 3) : null),
    }),
  };
});
const { siteTotals } = await import('./now.server');

describe('the site figures', () => {
  beforeEach(() => {
    siteTotals.reset();
    vi.spyOn(console, 'error').mockImplementation(() => {});
  });

  it('leave my own visits out', async () => {
    answer.owner = true;
    const t = await siteTotals(new Date());
    expect(t.day).toEqual({ views: 60, visitors: 8 });
    expect(t.top).toEqual([{ label: 'A', href: '/blog/a', views: 6 }]);
  });

  it('publish nothing when my share cannot be read, rather than count me as a visitor', async () => {
    answer.owner = false;
    expect(await siteTotals(new Date())).toEqual({ day: null, month: null, daily: [], top: [] });
  });
});
