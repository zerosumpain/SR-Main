import { createTTLCache } from './cache';

export type Stats = { pageviews: number; visitors: number };
export type DailyView = { date: string; count: number };
export type Referrer = { name: string; count: number };
export type PathViews = { path: string; views: number };

/**
 * Umami 3 renamed the page filter from `url` to `path` and answers `/stats`
 * with bare numbers where 2 answered `{ value }`. It IGNORES the old filter
 * rather than refusing it, so a stale call returns the whole site's figures
 * under one page's name. Production has been on 3 since 2026-11-09.
 */
type Figure = number | { value: number } | undefined;
const figure = (f: Figure): number => (typeof f === 'number' ? f : (f?.value ?? 0));

type Init = {
  baseUrl: string;
  websiteId: string;
  fetchFn?: typeof fetch;
  ttlMs?: number;
} & ({ apiKey: string } | { username: string; password: string });

export type UmamiClient = {
  getStatsForPath(path: string, days: number): Promise<Stats>;
  getStatsBatch(paths: string[], days: number): Promise<Record<string, Stats>>;
  getTopReferrers(path: string, days: number, limit?: number): Promise<Referrer[]>;
  getDailyViews(path: string, days: number): Promise<DailyView[]>;
  /** The whole site's page views and visitors since `days` ago. Null when Umami did not answer. */
  getSiteStats(days: number, who?: string): Promise<Stats | null>;
  /** The whole site's views, day by day. Null when Umami did not answer: an owner's share that failed must never read as nought. */
  getSiteDaily(days: number, who?: string): Promise<DailyView[] | null>;
  /** The most viewed paths, most first. Null when Umami did not answer. */
  getTopPaths(days: number, limit?: number, who?: string): Promise<PathViews[] | null>;
  /** Visitors in the last `minutes`, never cached. Null when Umami did not answer. */
  getRecentVisitors(minutes: number, who?: string): Promise<number | null>;
};

/** Public pages wait on these figures: a hung Umami must fail, so the last good ones answer. */
const TIMEOUT_MS = 5000;

export function createUmamiClient(init: Init): UmamiClient {
  const fetchFn = init.fetchFn ?? fetch;
  const cache = createTTLCache<string, unknown>({ ttlMs: init.ttlMs ?? 5 * 60 * 1000 });

  const range = (days: number): { startAt: number; endAt: number } => {
    const endAt = Date.now();
    const startAt = endAt - days * 24 * 60 * 60 * 1000;
    return { startAt, endAt };
  };

  // Bearer token resolver: a static apiKey, or a JWT obtained by logging in.
  let cachedToken: string | null = 'apiKey' in init ? init.apiKey : null;
  let loginPromise: Promise<string | null> | null = null;

  async function login(): Promise<string | null> {
    if (!('username' in init)) return null;
    try {
      const res = await fetchFn(`${init.baseUrl}/api/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username: init.username, password: init.password }),
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
      if (!res.ok) return null;
      const body = (await res.json()) as { token?: string };
      return body.token ?? null;
    } catch {
      return null;
    }
  }

  async function getToken(): Promise<string | null> {
    if (cachedToken) return cachedToken;
    if (!loginPromise) loginPromise = login().finally(() => { loginPromise = null; });
    cachedToken = await loginPromise;
    return cachedToken;
  }

  async function call<T>(pathAndQuery: string): Promise<T | null> {
    const token = await getToken();
    if (!token) return null;
    try {
      let res = await fetchFn(`${init.baseUrl}${pathAndQuery}`, {
        headers: { Authorization: `Bearer ${token}` },
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
      // JWT expired / invalidated — re-login once and retry.
      if (res.status === 401 && 'username' in init) {
        cachedToken = null;
        const fresh = await getToken();
        if (!fresh) return null;
        res = await fetchFn(`${init.baseUrl}${pathAndQuery}`, {
          headers: { Authorization: `Bearer ${fresh}` },
          signal: AbortSignal.timeout(TIMEOUT_MS),
        });
      }
      if (!res.ok) return null;
      return (await res.json()) as T;
    } catch {
      return null;
    }
  }

  const getStatsForPath: UmamiClient['getStatsForPath'] = (path, days) =>
    cache.getOrLoad(`stats|${path}|${days}`, async () => {
      const { startAt, endAt } = range(days);
      const q = `?startAt=${startAt}&endAt=${endAt}&path=${encodeURIComponent(path)}`;
      const r = await call<{ pageviews: Figure; visitors: Figure }>(
        `/api/websites/${init.websiteId}/stats${q}`,
      );
      if (!r) return { pageviews: 0, visitors: 0 };
      return { pageviews: figure(r.pageviews), visitors: figure(r.visitors) };
    }) as Promise<Stats>;

  const getStatsBatch: UmamiClient['getStatsBatch'] = async (paths, days) => {
    const entries = await Promise.all(paths.map(async (p) => [p, await getStatsForPath(p, days)] as const));
    return Object.fromEntries(entries);
  };

  const getTopReferrers: UmamiClient['getTopReferrers'] = (path, days, limit = 5) =>
    cache.getOrLoad(`refs|${path}|${days}|${limit}`, async () => {
      const { startAt, endAt } = range(days);
      const q = `?startAt=${startAt}&endAt=${endAt}&type=referrer&path=${encodeURIComponent(path)}&limit=${limit}`;
      const r = await call<Array<{ x: string; y: number }>>(
        `/api/websites/${init.websiteId}/metrics${q}`,
      );
      if (!r) return [];
      return r.map((row) => ({ name: row.x || '(direct)', count: row.y }));
    }) as Promise<Referrer[]>;

  const getDailyViews: UmamiClient['getDailyViews'] = (path, days) =>
    cache.getOrLoad(`daily|${path}|${days}`, async () => {
      const { startAt, endAt } = range(days);
      const q = `?startAt=${startAt}&endAt=${endAt}&unit=day&timezone=Europe/London&path=${encodeURIComponent(path)}`;
      const r = await call<{ pageviews: Array<{ x: string; y: number }> }>(
        `/api/websites/${init.websiteId}/pageviews${q}`,
      );
      if (!r?.pageviews) return [];
      return r.pageviews.map((row) => ({ date: row.x, count: row.y }));
    }) as Promise<DailyView[]>;

  const site = `/api/websites/${init.websiteId}`;
  /**
   * One identified visitor's share (`owner`: see $lib/analytics/identity).
   * Ask for the share and take it away; do not ask for everyone else. Umami's
   * "is not" filter also drops every visitor with no id, which is all of them.
   */
  const only = (who?: string) => (who ? `&distinctId=${encodeURIComponent(who)}` : '');

  const getSiteStats: UmamiClient['getSiteStats'] = (days, who) =>
    cache.getOrLoad(`site|${days}|${who ?? ''}`, async () => {
      const { startAt, endAt } = range(days);
      const r = await call<{ pageviews: Figure; visitors: Figure }>(`${site}/stats?startAt=${startAt}&endAt=${endAt}${only(who)}`);
      return r && { pageviews: figure(r.pageviews), visitors: figure(r.visitors) };
    }) as Promise<Stats | null>;

  const getSiteDaily: UmamiClient['getSiteDaily'] = (days, who) =>
    cache.getOrLoad(`site-daily|${days}|${who ?? ''}`, async () => {
      const { startAt, endAt } = range(days);
      const r = await call<{ pageviews: Array<{ x: string; y: number }> }>(
        `${site}/pageviews?startAt=${startAt}&endAt=${endAt}&unit=day&timezone=Europe/London${only(who)}`,
      );
      return r?.pageviews ? r.pageviews.map((row) => ({ date: row.x.slice(0, 10), count: row.y })) : null;
    }) as Promise<DailyView[] | null>;

  // From `metrics/expanded`: plain `metrics` answers with how many different
  // visitors a path had, so one person is one however often they come back.
  const getTopPaths: UmamiClient['getTopPaths'] = (days, limit = 60, who) =>
    cache.getOrLoad(`top|${days}|${limit}|${who ?? ''}`, async () => {
      const { startAt, endAt } = range(days);
      const r = await call<Array<{ name: string; pageviews: number | string }>>(`${site}/metrics/expanded?startAt=${startAt}&endAt=${endAt}&type=path&limit=${limit}${only(who)}`);
      return Array.isArray(r) ? r.map((row) => ({ path: row.name, views: Number(row.pageviews) || 0 })) : null;
    }) as Promise<PathViews[] | null>;

  // Not cached here: a five-minute-old "now" is not now. The callers memo it.
  // Not Umami's own /active either, which cannot leave one visitor out.
  const getRecentVisitors: UmamiClient['getRecentVisitors'] = async (minutes, who) => {
    const endAt = Date.now();
    const r = await call<{ visitors?: Figure }>(`${site}/stats?startAt=${endAt - minutes * 60_000}&endAt=${endAt}${only(who)}`);
    return r ? figure(r.visitors) : null;
  };

  return { getStatsForPath, getStatsBatch, getTopReferrers, getDailyViews, getSiteStats, getSiteDaily, getTopPaths, getRecentVisitors };
}

let singleton: UmamiClient | null = null;

export function getUmami(): UmamiClient | null {
  if (singleton) return singleton;
  const baseUrl = process.env.UMAMI_API_BASE;
  const websiteId = process.env.UMAMI_WEBSITE_ID;
  if (!baseUrl || !websiteId) return null;
  const apiKey = process.env.UMAMI_API_KEY;
  if (apiKey) {
    singleton = createUmamiClient({ baseUrl, websiteId, apiKey });
    return singleton;
  }
  const username = process.env.UMAMI_USERNAME;
  const password = process.env.UMAMI_PASSWORD;
  if (username && password) {
    singleton = createUmamiClient({ baseUrl, websiteId, username, password });
    return singleton;
  }
  return null;
}
