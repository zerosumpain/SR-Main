import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const fetch = vi.hoisted(() => vi.fn());
vi.mock('$lib/server/safe-fetch', () => ({ CRAWLER_USER_AGENT: 'StrangeRamblingsResearch/1.0', guardedPublicFetch: fetch }));

const { allows, holdHost, mayFetch, parseRobots, resetRobots, robotsVerdict, waitTurn } = await import('./robots.server');

const reply = (status: number, text = '') => ({ status, ok: status < 300, body: new TextEncoder().encode(text).buffer, headers: new Headers() });

beforeEach(() => {
  resetRobots();
  fetch.mockReset();
  vi.useFakeTimers();
});
afterEach(() => vi.useRealTimers());

describe('parseRobots', () => {
  const file = 'User-agent: *\nDisallow: /\n\nUser-agent: StrangeRamblingsResearch\nUser-agent: other\nDisallow: /private\nAllow: /private/open\nDisallow: /*.json$\nCrawl-delay: 5';

  it('prefers our own group, and the longest rule', () => {
    const rules = parseRobots(file);
    expect(allows(rules, '/page')).toBe(true);
    expect(allows(rules, '/private/x')).toBe(false);
    expect(allows(rules, '/private/open/x')).toBe(true);
    expect(allows(rules, '/a/b.json')).toBe(false);
    expect(allows(rules, '/a/b.json?x')).toBe(true);
    expect(rules.crawlDelay).toBe(5);
    expect(allows(parseRobots('User-agent: *\nDisallow: /'), '/page')).toBe(false);
  });
});

describe('mayFetch', () => {
  it('allows when there is no file, waits on a server error, and asks again only later', async () => {
    fetch.mockResolvedValueOnce(reply(404));
    expect(await mayFetch('https://a.example/x')).toBe(true);
    expect(await mayFetch('https://a.example/y')).toBe(true);
    expect(fetch).toHaveBeenCalledTimes(1);

    fetch.mockResolvedValueOnce(reply(500));
    expect(await robotsVerdict('https://b.example/x')).toBe('wait');
    vi.advanceTimersByTime(11 * 60_000);
    fetch.mockResolvedValueOnce(reply(200, 'User-agent: *\nDisallow: /x'));
    expect(await robotsVerdict('https://b.example/x')).toBe('disallowed');
  });
});

describe('waitTurn', () => {
  const done = (p: Promise<void>) => {
    const state = { done: false };
    void p.then(() => (state.done = true));
    return state;
  };

  it('spaces requests to one host by the crawl delay, never under 1.5 seconds', async () => {
    fetch.mockResolvedValue(reply(200, 'User-agent: *\nCrawl-delay: 4'));
    await mayFetch('https://slow.example/');
    await waitTurn('https://slow.example/1');
    const second = done(waitTurn('https://slow.example/2'));
    await vi.advanceTimersByTimeAsync(3_900);
    expect(second.done).toBe(false);
    await vi.advanceTimersByTimeAsync(200);
    expect(second.done).toBe(true);

    await waitTurn('https://quick.example/1');
    const next = done(waitTurn('https://quick.example/2'));
    await vi.advanceTimersByTimeAsync(1_400);
    expect(next.done).toBe(false);
    await vi.advanceTimersByTimeAsync(200);
    expect(next.done).toBe(true);
  });

  it('honours Retry-After, and gives up rather than sleep for long', async () => {
    holdHost('https://c.example/', '30');
    const held = done(waitTurn('https://c.example/1'));
    await vi.advanceTimersByTimeAsync(29_000);
    expect(held.done).toBe(false);
    await vi.advanceTimersByTimeAsync(2_000);
    expect(held.done).toBe(true);
    holdHost('https://d.example/', '3600');
    await expect(waitTurn('https://d.example/1')).rejects.toThrow('come back later');
  });

  it('stops waiting when told to', async () => {
    holdHost('https://e.example/', '30');
    const stop = new AbortController();
    const waiting = waitTurn('https://e.example/1', stop.signal);
    stop.abort(new Error('stopped'));
    await expect(waiting).rejects.toThrow('stopped');
  });
});
