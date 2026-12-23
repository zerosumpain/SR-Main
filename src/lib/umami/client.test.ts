import { describe, expect, it, vi } from 'vitest';
import { createUmamiClient } from './client';

function client(answers: Record<string, unknown>) {
  const asked: string[] = [];
  const fetchFn = vi.fn(async (url: string | URL | Request) => {
    const u = new URL(String(url));
    asked.push(u.pathname.split('/').pop() + u.search);
    const body = answers[u.pathname.split('/').pop()!];
    return body === undefined ? new Response('no', { status: 500 }) : Response.json(body);
  }) as unknown as typeof fetch;
  return { asked, umami: createUmamiClient({ baseUrl: 'http://umami.test', websiteId: 'w', apiKey: 'k', fetchFn }) };
}

describe('the Umami client against version 3', () => {
  it('filters a page by `path`, never the `url` that version 3 ignores', async () => {
    const { umami, asked } = client({ stats: { pageviews: 17, visitors: 9 }, metrics: [], pageviews: { pageviews: [] } });
    expect(await umami.getStatsForPath('/blog/a', 7)).toEqual({ pageviews: 17, visitors: 9 });
    await umami.getTopReferrers('/blog/a', 7);
    await umami.getDailyViews('/blog/a', 7);
    for (const q of asked) {
      expect(q).toContain('path=%2Fblog%2Fa');
      expect(q).not.toContain('url=');
    }
  });

  it('still reads the older { value } shape', async () => {
    const { umami } = client({ stats: { pageviews: { value: 3 }, visitors: { value: 2 } } });
    expect(await umami.getSiteStats(1)).toEqual({ pageviews: 3, visitors: 2 });
  });

  it('says null, not nought, when Umami does not answer', async () => {
    const { umami } = client({});
    expect(await umami.getSiteStats(1)).toBeNull();
    expect(await umami.getRecentVisitors(5)).toBeNull();
    expect(await umami.getTopPaths(28)).toBeNull();
    expect(await umami.getSiteDaily(28)).toBeNull();
  });

  it('does not remember a failure', async () => {
    const answers: Record<string, unknown> = {};
    const { umami } = client(answers);
    expect(await umami.getTopPaths(28)).toBeNull();
    answers.expanded = [{ name: '/', pageviews: '4' }];
    expect(await umami.getTopPaths(28)).toEqual([{ path: '/', views: 4 }]);
  });

  it('asks for one visitor\'s share by id, and keeps it apart from the whole', async () => {
    const { umami, asked } = client({ stats: { pageviews: 5, visitors: 1 }, expanded: [], pageviews: { pageviews: [] } });
    await umami.getSiteStats(1);
    await umami.getSiteStats(1, 'owner');
    await umami.getSiteDaily(28, 'owner');
    await umami.getTopPaths(28, 10, 'owner');
    expect(asked).toHaveLength(4);
    expect(asked[0]).not.toContain('distinctId');
    for (const q of asked.slice(1)) expect(q).toContain('distinctId=owner');
  });

  it('counts page views by path, not visitors: one person who comes back is counted each time', async () => {
    // `metrics` answers with how many different people; only `metrics/expanded` has the views, as text.
    const { umami, asked } = client({ metrics: [{ x: '/news', y: 1 }], expanded: [{ name: '/news', pageviews: '96', visitors: 1, visits: 40 }] });
    expect(await umami.getTopPaths(30, 5, 'owner')).toEqual([{ path: '/news', views: 96 }]);
    expect(asked[0]).toContain('expanded?');
    expect(asked[0]).toContain('distinctId=owner');
  });
});
