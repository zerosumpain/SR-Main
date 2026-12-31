import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';

// The ledger writes through Drizzle; these tests are about which provider the
// balancer picks and what it does when one fails, so the database is a stub.
const inserted: Record<string, unknown>[] = [];
vi.mock('$lib/db', () => ({
  db: {
    insert: () => ({ values: (row: Record<string, unknown>) => (inserted.push(row), Promise.resolve()) }),
    update: () => ({ set: () => ({ where: () => Promise.resolve() }) }),
  },
}));
const keys: { tavilyApiKey?: string; braveApiKey?: string } = {};
vi.mock('$lib/llm/keys', () => ({
  loadKeys: () => keys,
  getTavilyKey: () => {
    if (!keys.tavilyApiKey) throw new Error('Tavily API key not configured');
    return keys.tavilyApiKey;
  },
}));
// The Brave key lives in app_settings; this is that row.
vi.mock('$lib/server/models/settings', () => ({
  getSetting: async (key: string) => (key === 'brave.api_key' && keys.braveApiKey ? { value: keys.braveApiKey } : null),
}));
/** The keys as the balancer sees them. */
const k = () => ({ tavily: !!keys.tavilyApiKey, brave: !!keys.braveApiKey });

const { search, chooseProviders, decideProviders, resetSearchBalancer, searchBalancerStatus } = await import('./web-search');
const { resetTavilyUsageCache, tavilyAccountUsage } = await import('./tavily-usage');
const { setBraveSearches } = await import('./brave-usage');
const { AllowanceSpent, runInStep } = await import('$lib/context/research-step');
const { BRAVE_FREE_SEARCHES } = await import('./search-choice');

type Reply = { status?: number; body?: unknown; headers?: Record<string, string> };

/** A fetch that answers per provider and records what was asked. */
function stubProviders(replies: { tavily?: Reply[]; brave?: Reply[]; usage?: Reply }) {
  const calls: { provider: string; url: string }[] = [];
  const queue = { tavily: [...(replies.tavily ?? [])], brave: [...(replies.brave ?? [])] };
  const fetchMock = vi.fn(async (input: string | URL) => {
    const url = String(input);
    if (url.endsWith('/usage')) {
      const r = replies.usage ?? { status: 503, body: {} };
      return new Response(JSON.stringify(r.body ?? {}), { status: r.status ?? 200 });
    }
    const provider = url.includes('api.search.brave.com') ? 'brave' : 'tavily';
    calls.push({ provider, url });
    const r = queue[provider].shift() ?? { status: 500, body: { error: 'no reply queued' } };
    return new Response(JSON.stringify(r.body ?? {}), { status: r.status ?? 200, headers: r.headers });
  });
  vi.stubGlobal('fetch', fetchMock);
  return calls;
}

const tavilyOk: Reply = { body: { results: [{ title: 'T', url: 'https://t.example/a', content: 'tavily text', score: 0.8 }] } };
const braveOk = (remaining = 14_000): Reply => ({
  body: { web: { results: [{ title: '<strong>B</strong>', url: 'https://b.example/a', description: 'brave text', extra_snippets: ['more'] }] } },
  headers: {
    'x-ratelimit-limit': '1, 15000',
    'x-ratelimit-remaining': `0, ${remaining}`,
    'x-ratelimit-reset': '1, 86400',
    'x-ratelimit-policy': '1;w=1, 15000;w=2592000',
  },
});

beforeEach(() => {
  inserted.length = 0;
  keys.tavilyApiKey = 'tvly-test';
  keys.braveApiKey = 'BSAtestkey0000000000000';
  resetTavilyUsageCache();
  resetSearchBalancer();
  setBraveSearches(null);
  vi.useFakeTimers({ toFake: ['setTimeout', 'Date'] });
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('choosing a provider', () => {
  it('sends a search only to a provider that has a key', async () => {
    keys.braveApiKey = undefined;
    expect(chooseProviders('q', {}, k())).toEqual(['tavily']);
    keys.braveApiKey = 'BSAtestkey0000000000000';
    keys.tavilyApiKey = undefined;
    expect(chooseProviders('q', {}, k())).toEqual(['brave']);
    keys.braveApiKey = undefined;
    expect(chooseProviders('q', {}, k())).toEqual([]);
  });

  it('sends searches to Brave while it has free ones left, then to Tavily, then to Brave again', async () => {
    expect(chooseProviders('q', {}, k())).toEqual(['brave', 'tavily']);
    setBraveSearches(BRAVE_FREE_SEARCHES - 1);
    expect(chooseProviders('q', {}, k())[0]).toBe('brave');
    setBraveSearches(BRAVE_FREE_SEARCHES);
    expect(decideProviders('q', {}, k())).toEqual({ order: ['tavily', 'brave'], why: "Brave's free searches are used up this month" });
    stubProviders({ usage: { body: { account: { plan_usage: 1304, plan_limit: 1000 } } } });
    await tavilyAccountUsage();
    expect(chooseProviders('q', {}, k())).toEqual(['brave', 'tavily']);
  });

  it('reads Brave’s monthly limit of 0 as no cap, not as none left', async () => {
    // What the live API sends (2026-12-28).
    const metered = { ...braveOk(), headers: { 'x-ratelimit-limit': '50, 0', 'x-ratelimit-policy': '50;w=1, 0;w=2678400', 'x-ratelimit-remaining': '49, 0', 'x-ratelimit-reset': '1, 314765' } };
    stubProviders({ brave: [metered, metered] });
    expect((await search('one', { purpose: 'test' })).provider).toBe('brave');
    const status = await searchBalancerStatus();
    expect(status.remaining.brave).toBe(BRAVE_FREE_SEARCHES);
    expect(status.braveBurst.limit).toBe(50);
    expect(status.share).toEqual({ tavily: 0, brave: 1 });
    expect((await search('two', { purpose: 'test' })).provider).toBe('brave');
  });

  it('says which service answered, the cost and why', async () => {
    stubProviders({ brave: [braveOk(), { status: 500, body: {} }], tavily: [tavilyOk, tavilyOk] });
    expect((await search('q', { purpose: 'test' })).why).toBe('Brave, 1 search: Brave still has free searches this month.');
    expect((await search('q', { purpose: 'test', searchDepth: 'advanced' })).why).toBe('Tavily, advanced depth, 2 credits: only Tavily has advanced depth.');
    vi.advanceTimersByTime(1_000);
    expect((await search('q', { purpose: 'test', fresh: true })).why).toBe('Tavily, basic depth, 1 credit: Brave failed, so the search moved over.');
  });

  it('asks the other service when the first finds nothing, while that is free', async () => {
    const none: Reply = { body: { web: { results: [] } } };
    let calls = stubProviders({ brave: [none], tavily: [tavilyOk] });
    const found = await search('a', { purpose: 'test' });
    expect([found.provider, found.results.length, found.why]).toEqual(['tavily', 1, 'Tavily, basic depth, 1 credit: Brave found nothing, so the search moved over.']);
    expect(calls.map((c) => c.provider)).toEqual(['brave', 'tavily']);
    // Neither has any, or the other is down: nothing, and not an error.
    stubProviders({ brave: [none], tavily: [{ body: { results: [] } }] });
    expect(await search('b', { purpose: 'test' })).toMatchObject({ provider: 'brave', results: [] });
    stubProviders({ brave: [none], tavily: [{ status: 400, body: {} }] });
    expect(await search('c', { purpose: 'test' })).toMatchObject({ provider: 'brave', results: [] });
    resetTavilyUsageCache();
    calls = stubProviders({ brave: [none], tavily: [tavilyOk], usage: { body: { account: { plan_usage: 1304, plan_limit: 1000 } } } });
    await tavilyAccountUsage();
    expect((await search('d', { purpose: 'test' })).results).toEqual([]);
    expect(calls.map((c) => c.provider)).toEqual(['brave']);
  });

  it('sends answers, advanced depth and long domain lists to Tavily first', async () => {
    resetSearchBalancer();
    expect(chooseProviders('q', {}, k())[0]).toBe('brave');
    expect(chooseProviders('q', { includeAnswer: true }, k())).toEqual(['tavily', 'brave']);
    expect(chooseProviders('q', { searchDepth: 'advanced' }, k())).toEqual(['tavily', 'brave']);
    const many = Array.from({ length: 12 }, (_, i) => `site${i}.example`);
    expect(chooseProviders('q', { includeDomains: many }, k())).toEqual(['tavily']);
    expect(chooseProviders('q'.repeat(500), {}, k())).toEqual(['tavily']);
  });

  it('keeps a short domain allow-list on Brave as site: terms, filtered afterwards', async () => {
    resetSearchBalancer();
    const calls = stubProviders({
      brave: [{
        body: { web: { results: [
          { title: 'kept', url: 'https://www.pricerunner.com/x', description: 'd' },
          { title: 'dropped', url: 'https://elsewhere.example/y', description: 'd' },
        ] } },
      }],
    });
    const res = await search('kettle', { purpose: 'wishlist', includeDomains: ['pricerunner.com'] });
    expect(res.provider).toBe('brave');
    expect(new URL(calls[0].url).searchParams.get('q')).toBe('kettle (site:pricerunner.com)');
    expect(res.results.map((r) => r.title)).toEqual(['kept']);
  });
});

describe('searching', () => {
  it('returns Brave results in the Tavily shape, with a rank score and plain text', async () => {
    resetSearchBalancer();
    stubProviders({ brave: [braveOk()] });
    const res = await search('q', { purpose: 'test', maxResults: 5 });
    expect(res.provider).toBe('brave');
    expect(res.results).toEqual([{ title: 'B', url: 'https://b.example/a', content: 'brave text … more', score: 0.9 }]);
    const row = inserted.find((r) => r.actionType === 'brave_call');
    expect(row).toMatchObject({ provider: 'brave', status: 'completed', toolName: 'search' });
    expect((row!.input as Record<string, unknown>).quota).toEqual({ limit: 15000, remaining: 14000, resetSeconds: 86400 });
  });

  it('stops at a real Brave cap when its headers report one', async () => {
    stubProviders({ brave: [braveOk(0)] });
    await search('q', { purpose: 'test' });
    vi.advanceTimersByTime(1_000);
    expect((await searchBalancerStatus()).remaining.brave).toBe(0);
    expect(chooseProviders('q', {}, k())[0]).toBe('tavily');
  });

  it('fails over to the other provider at once, writing both attempts', async () => {
    resetSearchBalancer();
    stubProviders({ brave: [{ status: 500, body: { error: 'down' } }], tavily: [tavilyOk] });
    const res = await search('q', { purpose: 'test' });
    expect(res.provider).toBe('tavily');
    const rows = inserted.filter((r) => r.actionType === 'brave_call' || r.actionType === 'tavily_call');
    expect(rows.map((r) => [r.provider, r.status, (r.input as Record<string, unknown>).attempt])).toEqual([
      ['brave', 'failed', 1],
      ['tavily', 'completed', 2],
    ]);
    // Brave rests after a server error, so the next search goes straight to Tavily.
    expect(chooseProviders('q', {}, k())).toEqual(['tavily', 'brave']);
    expect((await searchBalancerStatus()).restReason.brave).toBe('server error 500');
  });

  it('rests Brave until its reset when the month is spent', async () => {
    resetSearchBalancer();
    stubProviders({
      brave: [{ status: 429, body: {}, headers: { 'x-ratelimit-limit': '1, 15000', 'x-ratelimit-remaining': '1, 0', 'x-ratelimit-reset': '1, 7200' } }],
      tavily: [tavilyOk],
    });
    await search('q', { purpose: 'test' });
    const status = (await searchBalancerStatus());
    expect(status.restReason.brave).toBe('monthly allowance spent');
    expect(new Date(status.restingUntil.brave!).getTime() - Date.now()).toBe(7_200_000);
  });

  it('moves a burst over Brave’s per-second limit to Tavily instead of queueing it', async () => {
    resetSearchBalancer();
    stubProviders({ brave: [braveOk()], tavily: [tavilyOk] });
    const first = await search('one', { purpose: 'test' });
    const second = await search('two', { purpose: 'test' });
    expect([first.provider, second.provider]).toEqual(['brave', 'tavily']);
    vi.advanceTimersByTime(1_000);
    expect(chooseProviders('three', {}, k())[0]).toBe('brave');
  });

  it('with one provider, retries it once after two seconds, as search always did', async () => {
    keys.braveApiKey = undefined;
    stubProviders({ tavily: [{ status: 502, body: {} }, tavilyOk] });
    const pending = search('q', { purpose: 'test' });
    await vi.advanceTimersByTimeAsync(2_000);
    const res = await pending;
    expect(res.provider).toBe('tavily');
    expect(inserted.filter((r) => r.actionType === 'tavily_call').map((r) => r.status)).toEqual(['failed', 'completed']);
  });

  it('does not fail over a search the caller cancelled', async () => {
    resetSearchBalancer();
    const controller = new AbortController();
    vi.stubGlobal('fetch', vi.fn(async () => {
      controller.abort();
      throw Object.assign(new Error('aborted'), { name: 'AbortError' });
    }));
    await expect(search('q', { purpose: 'test', signal: controller.signal })).rejects.toThrow('aborted');
    expect(inserted.filter((r) => r.actionType === 'tavily_call')).toHaveLength(0);
  });

  it('says plainly when no provider is configured', async () => {
    keys.tavilyApiKey = undefined;
    keys.braveApiKey = undefined;
    await expect(search('q', { purpose: 'test' })).rejects.toThrow('No web search provider configured');
  });
});

describe('the fixes a review asked for', () => {
  it('spaces a queue of Brave-only searches one burst slot apart instead of waking them together', async () => {
    keys.tavilyApiKey = undefined;
    const sentAt: number[] = [];
    vi.stubGlobal('fetch', vi.fn(async () => {
      sentAt.push(Date.now());
      const r = braveOk();
      return new Response(JSON.stringify(r.body), { headers: r.headers });
    }));
    await search('first', { purpose: 'test' });
    sentAt.length = 0;
    const all = Promise.all(['a', 'b', 'c'].map((q) => search(q, { purpose: 'test' })));
    await vi.advanceTimersByTimeAsync(3_000);
    await all;
    expect(sentAt).toHaveLength(3);
    expect(sentAt[1] - sentAt[0]).toBeGreaterThanOrEqual(1_000);
    expect(sentAt[2] - sentAt[1]).toBeGreaterThanOrEqual(1_000);
  });

  it('forgets Brave’s “0 left” once its reset time passes, so it is chosen again next month', async () => {
    resetSearchBalancer();
    stubProviders({
      brave: [{ status: 429, body: {}, headers: { 'x-ratelimit-limit': '1, 15000', 'x-ratelimit-remaining': '1, 0', 'x-ratelimit-reset': '1, 3600' } }],
      tavily: [tavilyOk],
    });
    await search('q', { purpose: 'test' });
    expect((await searchBalancerStatus()).remaining.brave).toBe(0);
    vi.advanceTimersByTime(3_600_000);
    expect((await searchBalancerStatus()).remaining.brave).toBe(BRAVE_FREE_SEARCHES);
    expect(chooseProviders('q', {}, k())[0]).toBe('brave');
  });

  it('asks only the named provider when a caller names one', async () => {
    resetSearchBalancer();
    expect(chooseProviders('q', { provider: 'tavily' }, k())).toEqual(['tavily']);
    keys.tavilyApiKey = undefined;
    await expect(search('q', { purpose: 'test', provider: 'tavily' })).rejects.toThrow('Tavily API key not configured');
  });

  it('says why when only Brave has a key and Brave cannot take the search', async () => {
    keys.tavilyApiKey = undefined;
    await expect(search('x'.repeat(500), { purpose: 'test' })).rejects.toThrow('too long for Brave Search');
  });

  it('counts a Brave search in the research run meter without Tavily credits', async () => {
    const { runWithResearchMeter } = await import('$lib/context/research-meter');
    resetSearchBalancer();
    stubProviders({ brave: [braveOk()] });
    const res = await runWithResearchMeter('run-1', () => search('q', { purpose: 'research.phase1' }));
    expect(res.provider).toBe('brave');
  });

  it('gives Brave a date range on a general search and a bucket on news', async () => {
    resetSearchBalancer();
    vi.setSystemTime(new Date('2026-03-10T12:00:00Z'));
    const calls = stubProviders({ brave: [braveOk(), { body: { results: [] } }] });
    await search('q', { purpose: 'test', days: 7 });
    vi.advanceTimersByTime(1_000);
    await search('q', { purpose: 'test', days: 7, topic: 'news' });
    expect(new URL(calls[0].url).pathname).toBe('/res/v1/web/search');
    expect(new URL(calls[0].url).searchParams.get('freshness')).toBe('2026-03-03to2026-03-10');
    expect(new URL(calls[1].url).pathname).toBe('/res/v1/news/search');
    expect(new URL(calls[1].url).searchParams.get('freshness')).toBe('pw');
  });
});

describe('the search memory', () => {
  const hits = () => inserted.filter((r) => (r.input as { options?: { cached?: boolean } } | undefined)?.options?.cached);
  const step = (reserve: () => Promise<boolean>) => ({ stepId: 's', sessionId: 'r', reservePaidSearch: reserve, reserveModelCall: async () => true });

  it('answers the same question from memory, however it is spaced and capitalised, at no cost', async () => {
    const calls = stubProviders({ brave: [braveOk()] });
    const first = await search('Heat  pumps', { purpose: 'test' });
    vi.advanceTimersByTime(60_000);
    const again = await search('heat pumps ', { purpose: 'other' });
    expect(calls).toHaveLength(1);
    expect(again.results).toEqual(first.results);
    expect(again.why).toBe('Brave, no charge: the same search was made 1 minute ago.');
    expect(hits()).toHaveLength(1);
    expect(hits()[0]).toMatchObject({ actionType: 'tavily_call', input: { credits: 0, purpose: 'other', options: { cached: true, answeredBy: 'brave' } } });
  });

  it('keeps Brave results fifteen minutes and no longer', async () => {
    const calls = stubProviders({ brave: [braveOk(), braveOk()] });
    await search('q', { purpose: 'test' });
    vi.advanceTimersByTime(15 * 60_000);
    await search('q', { purpose: 'test' });
    expect(calls).toHaveLength(2);
  });

  it('keeps Tavily results for hours', async () => {
    keys.braveApiKey = undefined;
    const calls = stubProviders({ tavily: [tavilyOk, tavilyOk] });
    await search('q', { purpose: 'test' });
    vi.advanceTimersByTime(5 * 60 * 60_000);
    await search('q', { purpose: 'test' });
    expect(calls).toHaveLength(1);
    vi.advanceTimersByTime(2 * 60 * 60_000);
    await search('q', { purpose: 'test' });
    expect(calls).toHaveLength(2);
  });

  it('asks again when the options differ or the caller says fresh', async () => {
    const calls = stubProviders({ brave: [braveOk(), braveOk(), braveOk()] });
    await search('q', { purpose: 'test' });
    vi.advanceTimersByTime(1_000);
    await search('q', { purpose: 'test', maxResults: 3 });
    vi.advanceTimersByTime(1_000);
    await search('q', { purpose: 'test', fresh: true });
    expect(calls).toHaveLength(3);
    expect(hits()).toHaveLength(0);
  });

  it('shares one request between identical calls made together', async () => {
    const calls = stubProviders({ brave: [braveOk()] });
    const [a, b] = await Promise.all([search('q', { purpose: 'test' }), search('q', { purpose: 'test' })]);
    expect(calls).toHaveLength(1);
    expect(a.results).toEqual(b.results);
    expect(hits()).toHaveLength(1);
  });

  it('lets one caller cancel without taking the answer from the other', async () => {
    const calls = stubProviders({ brave: [braveOk()] });
    const controller = new AbortController();
    const gone = search('q', { purpose: 'test', signal: controller.signal }).catch((e: Error) => e.name);
    const stays = search('q', { purpose: 'test' });
    await Promise.resolve();
    controller.abort();
    expect(await gone).toBe('AbortError');
    expect((await stays).results).toHaveLength(1);
    expect(calls).toHaveLength(1);
  });

  it('inside a research step, takes each paid search from the allowance and none for a remembered one', async () => {
    const calls = stubProviders({ brave: [braveOk()] });
    const reserve = vi.fn(async () => true);
    await runInStep(step(reserve), () => search('q', { purpose: 'test' }));
    await runInStep(step(reserve), () => search('q', { purpose: 'test' }));
    expect(reserve).toHaveBeenCalledTimes(1);
    expect(calls).toHaveLength(1);
  });

  it('throws AllowanceSpent without calling anyone when there is nothing left', async () => {
    const calls = stubProviders({ brave: [braveOk()] });
    await expect(runInStep(step(async () => false), () => search('q', { purpose: 'test' }))).rejects.toThrow(AllowanceSpent);
    expect(calls).toHaveLength(0);
  });

  it('does not let one run’s empty allowance refuse another’s identical search', async () => {
    const calls = stubProviders({ brave: [braveOk()] });
    const refused = runInStep(step(async () => false), () => search('q', { purpose: 'test' })).catch((e: Error) => e.name);
    const allowed = runInStep(step(async () => true), () => search('q', { purpose: 'test' }));
    expect(await refused).toBe('AllowanceSpent');
    expect((await allowed).results).toHaveLength(1);
    expect(calls).toHaveLength(1);
  });
});

describe('every search goes through the balancer', () => {
  // The provider clients are for the balancer and the key tests alone. A
  // caller importing one directly would bypass the split and the failover —
  // the point of the balancer is that no search can.
  const ALLOWED = new Set([
    'src/lib/deepdive/web-search.ts',
    'src/routes/api/admin/deepdive/test-tavily/+server.ts',
    'src/routes/api/admin/deepdive/test-brave/+server.ts',
  ]);
  const DIRECT = /\b(tavilySearch|braveSearch)\b[^;]*from\s+['"](\$lib\/deepdive|\.)\/(tavily|brave)['"]|import\(\s*['"]\$lib\/deepdive\/(tavily|brave)['"]\s*\)[^;]*\b(tavilySearch|braveSearch|search)\b|\bsearch\b[^;]*from\s+['"](\$lib\/deepdive|\.)\/tavily['"]/s;
  const RAW_API = /api\.tavily\.com\/search|api\.search\.brave\.com/;

  function walk(dir: string, out: string[] = []): string[] {
    for (const name of readdirSync(dir)) {
      const path = join(dir, name);
      if (statSync(path).isDirectory()) walk(path, out);
      else if (/\.(ts|js|svelte)$/.test(name) && !/\.test\.ts$/.test(name)) out.push(path);
    }
    return out;
  }

  it('has no direct provider search outside the balancer', async () => {
    const offenders = walk('src').filter((file) => {
      if (ALLOWED.has(file) || file === 'src/lib/deepdive/tavily.ts' || file === 'src/lib/deepdive/brave.ts') return false;
      const text = readFileSync(file, 'utf-8');
      return DIRECT.test(text) || RAW_API.test(text);
    });
    expect(offenders).toEqual([]);
  });
});
