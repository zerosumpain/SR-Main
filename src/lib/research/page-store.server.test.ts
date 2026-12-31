/** The reading ladder, with the network stubbed. */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { runInStep } from '$lib/context/research-step';

const net = vi.hoisted(() => ({ fetch: vi.fn(), verdict: vi.fn(), tavily: vi.fn() }));
vi.mock('$lib/db', () => ({ db: {} }));
vi.mock('$lib/server/safe-fetch', () => ({ CRAWLER_USER_AGENT: 'bot', guardedPublicFetch: net.fetch }));
vi.mock('$lib/server/ssrf-guard', () => ({
  assertPublicUrl: async (url: string) => {
    if (url.includes('192.168.')) throw new Error('private address');
  },
}));
vi.mock('./robots.server', () => ({ robotsVerdict: net.verdict, waitTurn: async () => {}, holdHost: () => {} }));
vi.mock('$lib/deepdive/tavily', () => ({ extract: net.tavily }));

const { fetchPage, looksRefused, pageMetadata } = await import('./page-store.server');

const words = 'The committee published its findings on school funding in the region. '.repeat(12);
const html = (title: string, body: string, head = '') => `<html><head><title>${title}</title>${head}</head><body><article><p>${body}</p></article></body></html>`;
const reply = (status: number, body = '', type = 'text/html', url = 'https://a.example/p') => ({
  status,
  ok: status < 300,
  headers: new Headers({ 'content-type': type, etag: '"1"' }),
  body: new TextEncoder().encode(body).buffer,
  finalUrl: url,
  truncated: false,
});
const archive = (text: string) => (url: string) =>
  url.startsWith('https://archive.org/')
    ? reply(200, JSON.stringify({ archived_snapshots: { closest: { available: true, status: '200', timestamp: '20250101000000' } } }), 'application/json', url)
    : url.startsWith('https://web.archive.org/')
      ? reply(200, html('Old copy', text), 'text/html', url)
      : reply(404);

beforeEach(() => {
  vi.resetAllMocks();
  net.verdict.mockResolvedValue('allowed');
  delete process.env.SCRAPER_SERVICE_URL;
  delete process.env.SCRAPER_PUBLIC_ONLY;
  vi.unstubAllGlobals();
});

describe('fetchPage', () => {
  it('reads a page with its author, date and validators', async () => {
    net.fetch.mockResolvedValue(reply(200, html('Findings', words, '<meta name="author" content="A Writer"><meta property="article:published_time" content="2025-02-03">')));
    const page = await fetchPage('https://a.example/p');
    expect(page).toMatchObject({ state: 'ok', via: 'local', etag: '"1"', author: 'A Writer' });
    expect(page.publishedAt?.toISOString().slice(0, 10)).toBe('2025-02-03');
    expect(page.text).toContain('school funding');
  });

  it('sends the validators and reports no change', async () => {
    net.fetch.mockResolvedValue(reply(304));
    expect(await fetchPage('https://a.example/p', { etag: '"1"' })).toMatchObject({ state: 'unchanged' });
    expect(net.fetch.mock.calls[0][1].headers['If-None-Match']).toBe('"1"');
  });

  it('records a challenge page as blocked, not as the page', async () => {
    net.fetch.mockResolvedValue(reply(200, html('Just a moment...', 'Please enable cookies to continue to the site.')));
    const page = await fetchPage('https://a.example/p', { directOnly: true });
    expect(page).toMatchObject({ state: 'blocked' });
    expect(page.text).toBeUndefined();
  });

  it('takes an archived copy of a page that has gone', async () => {
    net.fetch.mockImplementation(async (url: string) => archive(words)(url));
    expect(await fetchPage('https://a.example/p')).toMatchObject({ state: 'ok', via: 'archive' });
    expect(await fetchPage('https://a.example/p', { directOnly: true })).toMatchObject({ state: 'gone' });
  });

  it('says whether another try soon could help', async () => {
    for (const [status, passing] of [[503, true], [500, true], [429, true], [418, false]] as const) {
      net.fetch.mockResolvedValue(reply(status));
      expect(!!(await fetchPage('https://a.example/p', { directOnly: true })).passing, String(status)).toBe(passing);
    }
    net.fetch.mockRejectedValue(new Error('timed out'));
    expect(await fetchPage('https://a.example/p', { directOnly: true })).toMatchObject({ state: 'failed', passing: true });
  });

  it('takes nothing from the browser unless it says it ended on a public address', async () => {
    process.env.SCRAPER_PUBLIC_ONLY = '1';
    process.env.SCRAPER_SERVICE_URL = 'https://browser.example/run';
    net.fetch.mockImplementation(async (url: string) => (url.startsWith('https://a.example') ? reply(403) : reply(404)));
    const browser = vi.fn();
    vi.stubGlobal('fetch', browser);
    const ended = (url?: string) => browser.mockResolvedValue(new Response(JSON.stringify({ success: true, pages: [{ url, fields: { text: words } }] })));
    ended('https://a.example/p');
    expect(await fetchPage('https://a.example/p')).toMatchObject({ state: 'ok', via: 'browser' });
    expect(JSON.parse(browser.mock.calls[0][1].body)).toMatchObject({ publicOnly: true });
    ended('http://192.168.1.1/admin');
    expect(await fetchPage('https://a.example/p')).toMatchObject({ state: 'blocked' });
    ended(undefined);
    expect(await fetchPage('https://a.example/p')).toMatchObject({ state: 'blocked' });
  });

  it('leaves the browser alone until its machine is known to keep to public addresses', async () => {
    process.env.SCRAPER_SERVICE_URL = 'https://browser.example/run';
    net.fetch.mockImplementation(async (url: string) => (url.startsWith('https://a.example') ? reply(403) : reply(404)));
    const browser = vi.fn();
    vi.stubGlobal('fetch', browser);
    expect(await fetchPage('https://a.example/p')).toMatchObject({ state: 'blocked' });
    expect(browser).not.toHaveBeenCalled();
  });

  it('goes no further when robots.txt says no', async () => {
    net.verdict.mockResolvedValue('disallowed');
    expect(await fetchPage('https://a.example/p', { allowPaid: true })).toMatchObject({ state: 'blocked' });
    expect(net.fetch).not.toHaveBeenCalled();
    expect(net.tavily).not.toHaveBeenCalled();
  });

  it('pays for a read only when allowed, and only with allowance left', async () => {
    net.fetch.mockImplementation(async (url: string) => (url.startsWith('https://a.example') ? reply(403) : reply(503)));
    net.tavily.mockResolvedValue({ results: [{ url: 'https://a.example/p', raw_content: words }] });
    expect(await fetchPage('https://a.example/p')).toMatchObject({ state: 'blocked' });
    expect(net.tavily).not.toHaveBeenCalled();
    const spend = (ok: boolean) =>
      runInStep({ stepId: 's', sessionId: 'r', reservePaidSearch: async () => ok, reserveModelCall: async () => true }, () => fetchPage('https://a.example/p', { allowPaid: true }));
    expect(await spend(false)).toMatchObject({ state: 'blocked' });
    expect(net.tavily).not.toHaveBeenCalled();
    expect(await spend(true)).toMatchObject({ state: 'ok', via: 'tavily' });
  });
});

describe('looksRefused', () => {
  it('leaves a long article about sign-in pages alone', () => {
    expect(looksRefused('Sign in flows compared', words.repeat(5), 'https://a.example/p')).toBe(false);
    expect(looksRefused('Sign in', 'Email Password', 'https://a.example/p')).toBe(true);
    expect(looksRefused('Home', 'Welcome back', 'https://a.example/login?next=p', 'https://a.example/p')).toBe(true);
  });

  it('reads metadata from JSON-LD too', () => {
    expect(pageMetadata('<script type="application/ld+json">{"datePublished":"2024-01-05","author":[{"@type":"Person","name":"Bo"}]}</script>').author).toBe('Bo');
  });
});
