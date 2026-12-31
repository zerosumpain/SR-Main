/**
 * The search balancer — every web search the site makes comes through here.
 *
 * Two providers stand behind it: Tavily (`./tavily`) and Brave Search
 * (`./brave`). Brave answers first while it has free searches left this month,
 * then Tavily. Tavily's smaller allowance is kept for what only it can do:
 * page extraction, advanced depth and written answers.
 *
 * Brave's plan is metered with no monthly cap, which its headers report as a
 * limit of 0. That 0 means "no cap", not "none left": read as the latter it
 * sent nearly every search to Tavily until 2026-12-28. What stands in for the
 * cap is the month's included credit, counted from our own ledger
 * (`./brave-usage`, `BRAVE_FREE_SEARCHES`).
 *
 * What overrides that order:
 * - A provider with no key is never chosen. With one key configured, the
 *   balancer is that provider plus a retry, exactly as search was before.
 * - A request only Tavily serves well — an `includeAnswer` (Brave writes no
 *   answer), an `advanced` depth (Tavily's richer passages), or a query or
 *   domain list longer than Brave accepts — goes to Tavily first.
 * - Brave's burst limit (50 requests a second on this plan, by its headers) is
 *   tracked here. A search that would exceed it goes to Tavily instead, so a research
 *   run's parallel fan-out spreads over both providers rather than queueing.
 *   When Brave is the only choice, each search reserves the next free slot
 *   before it waits, so a queue of them goes out one slot apart rather than
 *   waking together and tripping the limit.
 * - A caller can name a provider (`provider`). Only the `tavily_search` tool
 *   does, because John asks for Tavily by name when he uses it.
 * - A provider that refuses is rested: until its allowance resets when it
 *   says it is spent, a few minutes for a bad key or a server error.
 *
 * A failed request fails over to the other provider once; with only one
 * provider available it is retried once after two seconds, as before. Each
 * attempt is written to the ledger by the provider client that made it, so
 * /admin/ops/tavily shows both providers' usage, failovers included.
 *
 * The same search is not paid for twice. A query and options asked again
 * within a freshness window gets the earlier answer, and identical searches in
 * flight together share one request; each is written to the ledger at zero
 * credits so the saving shows. Brave's terms forbid keeping its results, so
 * they live only in this process for fifteen minutes. Tavily's are also kept in
 * `app_settings` (`search.memory.<hash>`), where the web and worker processes
 * both find them, and are deleted once stale. `fresh: true` skips the memory.
 *
 * Inside a research step each paid search is first taken from the run's
 * allowance (`$lib/context/research-step`); refused means `AllowanceSpent`.
 *
 * Extraction stays with Tavily (`extract` in `./tavily`): Brave has no
 * equivalent.
 */
import { createHash } from 'node:crypto';
import { and, eq, like, lt } from 'drizzle-orm';
import { db } from '$lib/db';
import { appSettings } from '$lib/db/schema';
import { AllowanceSpent, currentStepSpend } from '$lib/context/research-step';
import { loadKeys } from '$lib/llm/keys';
import { countBraveSearch, searchCredits } from '$lib/context/research-meter';
import { cachedTavilyAccountUsage, tavilyAccountUsage } from './tavily-usage';
import { cachedBraveSearches, refreshBraveSearches } from './brave-usage';
import { BRAVE_FREE_SEARCHES } from './search-choice';
import { tavilySearch, TavilyHttpError, type TavilySearchResponse, type TavilySearchResult } from './tavily';
import { braveSearch, braveCanServe, getBraveApiKey, BraveHttpError, type BraveRateLimits } from './brave';
import { recordTavilyCall, type SearchProvider, type SearchQuota } from './tavily-ledger';

export type { SearchProvider };
export type WebSearchResult = TavilySearchResult;
export interface WebSearchResponse extends TavilySearchResponse {
  /** Which provider answered. */
  provider: SearchProvider;
  /** Why it was that one, and at what cost, in words. */
  why: string;
}

export interface WebSearchOptions {
  /** What is searching, for the ledger — see `TavilyCall.purpose`. */
  purpose: string;
  maxResults?: number;
  searchDepth?: 'basic' | 'advanced';
  includeAnswer?: boolean;
  topic?: 'general' | 'news';
  days?: number;
  excludeDomains?: string[];
  /**
   * Restrict results to these domains. Used only by an `exclusive` research
   * scope — a `bounded` scope expresses its preference through ranking so a
   * thin allow-list cannot starve the run. See `$lib/deepdive/scope`.
   */
  includeDomains?: string[];
  signal?: AbortSignal;
  /** Ask this provider only, with the usual one retry. Unset: the balancer chooses. */
  provider?: SearchProvider;
  /** Search again even if the same question was answered a moment ago. */
  fresh?: boolean;
}

/** Which providers have a key. Read per search: either key can change at runtime. */
export type ProviderKeys = Record<SearchProvider, boolean>;

/** Tavily's allowance until its usage endpoint answers, within a minute of the first search. */
const DEFAULT_TAVILY_LEFT = 1_000;
/** Brave requests a second until its headers say. Too high costs one refused request, handed to Tavily. */
const DEFAULT_BRAVE_BURST = 10;
const RETRY_DELAY_MS = 2_000;
/** Rest after a refused key, a server error or a dropped connection. */
const SHORT_REST_MS = 5 * 60_000;
/** Rest after a plan-limit refusal that gives no reset time. */
const LIMIT_REST_MS = 60 * 60_000;
/** Never rest longer than a month, whatever a header claims. */
const MAX_REST_MS = 31 * 86_400_000;

/** Brave's terms allow no more than passing use of its results. */
const BRAVE_MEMORY_MS = 15 * 60_000;
/** News, and anything asked about the last day, goes stale quickly. */
const NEWS_MEMORY_MS = 15 * 60_000;
const TAVILY_MEMORY_MS = 6 * 60 * 60_000;
const MEMORY_MAX = 200;
const MEMORY_PREFIX = 'search.memory.';

const NAME: Record<SearchProvider, string> = { tavily: 'Tavily', brave: 'Brave' };

interface State {
  restUntil: Record<SearchProvider, number>;
  restReason: Record<SearchProvider, string | null>;
  brave: { monthly: SearchQuota | null; monthlyAt: number | null; burstLimit: number; burstWindowMs: number; sent: number[] };
  served: Record<SearchProvider, number>;
  lastError: Record<SearchProvider, string | null>;
}

function freshState(): State {
  return {
    restUntil: { tavily: 0, brave: 0 },
    restReason: { tavily: null, brave: null },
    brave: { monthly: null, monthlyAt: null, burstLimit: DEFAULT_BRAVE_BURST, burstWindowMs: 1_000, sent: [] },
    served: { tavily: 0, brave: 0 },
    lastError: { tavily: null, brave: null },
  };
}

let state = freshState();

interface Remembered {
  at: number;
  response: WebSearchResponse;
}
/** A request under way, and how many callers are still waiting for it. */
interface Shared {
  promise: Promise<WebSearchResponse>;
  abort: AbortController;
  waiting: number;
}

const memory = new Map<string, Remembered & { timer: ReturnType<typeof setTimeout> }>();
const inFlight = new Map<string, Shared>();

/** Test seam — forgets rests, quotas, counts and remembered searches. */
export function resetSearchBalancer(): void {
  state = freshState();
  for (const m of memory.values()) clearTimeout(m.timer);
  memory.clear();
  inFlight.clear();
}

export async function providerKeys(): Promise<ProviderKeys> {
  return { tavily: !!loadKeys().tavilyApiKey, brave: !!(await getBraveApiKey()) };
}

/**
 * Brave's last reported allowance, or null once its reset time has passed: a
 * "0 left" read on the 28th must not keep Brave unchosen through the next
 * month, when nothing but a Brave request would ever replace it.
 */
function braveMonthly(now: number): SearchQuota | null {
  const { monthly, monthlyAt } = state.brave;
  if (!monthly || monthlyAt === null) return null;
  if (monthly.resetSeconds !== null && now >= monthlyAt + monthly.resetSeconds * 1_000) {
    state.brave.monthly = null;
    state.brave.monthlyAt = null;
    return null;
  }
  return monthly;
}

/** Searches each provider can still make this month, as best known now. */
export function remainingSearches(depth: 'basic' | 'advanced' = 'basic', now = Date.now()): Record<SearchProvider, number> {
  const tavily = cachedTavilyAccountUsage();
  const tavilyLeft =
    tavily && tavily.limit !== null ? Math.max(0, tavily.limit - tavily.used) / searchCredits(depth) : DEFAULT_TAVILY_LEFT;
  const monthly = braveMonthly(now);
  const free = Math.max(0, BRAVE_FREE_SEARCHES - (cachedBraveSearches(now) ?? 0));
  // A limit of 0 is Brave's way of saying the plan has no monthly cap.
  const capped = monthly?.limit && typeof monthly.remaining === 'number' ? Math.max(0, monthly.remaining) : Infinity;
  return { tavily: tavilyLeft, brave: Math.min(free, capped) };
}

/**
 * When the next Brave request may go out. `sent` holds past sends and the
 * future slots already reserved, so a queue of waiting searches each get a
 * later slot rather than all the same one.
 */
function braveSlotAt(now: number): number {
  const { burstLimit, burstWindowMs } = state.brave;
  state.brave.sent = state.brave.sent.filter((t) => now - t < burstWindowMs).sort((a, b) => a - b);
  const sent = state.brave.sent;
  if (sent.length < burstLimit) return now;
  return Math.max(now, sent[sent.length - burstLimit] + burstWindowMs);
}

/** Milliseconds until Brave's burst window has room for another request. */
function braveBurstWait(now: number): number {
  return braveSlotAt(now) - now;
}

/** The providers to try, in order, and why the first is first. */
export function decideProviders(
  query: string,
  options: Omit<WebSearchOptions, 'purpose' | 'signal'>,
  keys: ProviderKeys,
  now = Date.now(),
): { order: SearchProvider[]; why: string } {
  if (options.provider) return { order: keys[options.provider] ? [options.provider] : [], why: 'it was asked for by name' };
  const braveFits = braveCanServe(query, options);
  const usable = (p: SearchProvider) => keys[p] && (p === 'tavily' || braveFits);
  const rested = (p: SearchProvider) => state.restUntil[p] > now;

  const candidates = (['tavily', 'brave'] as const).filter(usable);
  if (candidates.length === 0) return { order: [], why: '' };
  if (candidates.length === 1) return { order: candidates, why: keys.brave && !braveFits ? 'the search is too long for Brave' : 'it is the only search service set up' };

  const awake = candidates.filter((p) => !rested(p));
  // Both resting: try them anyway, soonest awake first, rather than refuse.
  if (awake.length === 0) return { order: [...candidates].sort((a, b) => state.restUntil[a] - state.restUntil[b]), why: 'both services refused recently and this one is due back first' };
  if (awake.length === 1) {
    const other: SearchProvider = awake[0] === 'tavily' ? 'brave' : 'tavily';
    return { order: [awake[0], other], why: `${NAME[other]} is resting (${state.restReason[other] ?? 'it refused'})` };
  }

  if (options.searchDepth === 'advanced') return { order: ['tavily', 'brave'], why: 'only Tavily has advanced depth' };
  if (options.includeAnswer) return { order: ['tavily', 'brave'], why: 'only Tavily writes a summary answer' };
  if (braveBurstWait(now) > 0) return { order: ['tavily', 'brave'], why: 'Brave was at its limit for searches a second' };

  const left = remainingSearches(options.searchDepth, now);
  if (left.brave > 0) return { order: ['brave', 'tavily'], why: 'Brave still has free searches this month' };
  if (left.tavily > 0) return { order: ['tavily', 'brave'], why: "Brave's free searches are used up this month" };
  // Both allowances gone: Brave's price per extra search is the lower.
  return { order: ['brave', 'tavily'], why: 'both free allowances are used up and Brave costs less per search' };
}

/** Just the order. */
export function chooseProviders(...args: Parameters<typeof decideProviders>): SearchProvider[] {
  return decideProviders(...args).order;
}

function rest(provider: SearchProvider, ms: number, reason: string, now = Date.now()): void {
  state.restUntil[provider] = Math.max(state.restUntil[provider], now + Math.min(ms, MAX_REST_MS));
  state.restReason[provider] = reason;
}

function noteBraveLimits(limits: BraveRateLimits, now: number): void {
  if (limits.monthly) {
    state.brave.monthly = limits.monthly;
    state.brave.monthlyAt = now;
  }
  if (limits.perWindow && limits.perWindow.limit > 0) {
    state.brave.burstLimit = limits.perWindow.limit;
    state.brave.burstWindowMs = Math.max(1, limits.perWindow.windowSeconds) * 1_000;
  }
}

/** Why a request failed, turned into how long its provider should rest. */
function noteFailure(provider: SearchProvider, err: unknown, now = Date.now()): void {
  state.lastError[provider] = err instanceof Error ? err.message.slice(0, 200) : String(err);
  if (err instanceof BraveHttpError) {
    noteBraveLimits(err.limits, now);
    if (err.status === 429) {
      const monthly = err.limits.monthly;
      if (monthly?.remaining === 0) {
        rest('brave', (monthly.resetSeconds ?? LIMIT_REST_MS / 1_000) * 1_000, 'monthly allowance spent', now);
      } else {
        // Burst limit: the window is a second long, so step aside for one.
        rest('brave', state.brave.burstWindowMs, 'rate limited', now);
      }
      return;
    }
    if (err.status === 402) return rest('brave', LIMIT_REST_MS, 'plan refused the request', now);
    if (err.status === 401 || err.status === 403) return rest('brave', SHORT_REST_MS, 'key refused', now);
    if (err.status >= 500) return rest('brave', SHORT_REST_MS, `server error ${err.status}`, now);
    return;
  }
  if (err instanceof TavilyHttpError) {
    // 432 and 433 are Tavily's plan and pay-as-you-go limits.
    if (err.status === 432 || err.status === 433) return rest('tavily', LIMIT_REST_MS, 'plan limit reached', now);
    if (err.status === 429) return rest('tavily', 60_000, 'rate limited', now);
    if (err.status === 401 || err.status === 403) return rest('tavily', SHORT_REST_MS, 'key refused', now);
    if (err.status >= 500) return rest('tavily', SHORT_REST_MS, `server error ${err.status}`, now);
    return;
  }
  // No response at all — a timeout or a dropped connection.
  rest(provider, SHORT_REST_MS / 5, 'no response', now);
}

/** What one search costs on a provider, in words. Brave has one depth, whatever was asked for. */
function costOf(provider: SearchProvider, depth: WebSearchOptions['searchDepth'] = 'basic'): string {
  if (provider === 'brave') return '1 search';
  const n = searchCredits(depth);
  return `${depth} depth, ${n} credit${n === 1 ? '' : 's'}`;
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function ask(provider: SearchProvider, query: string, options: WebSearchOptions, attempt: number): Promise<Omit<WebSearchResponse, 'why'>> {
  if (provider === 'tavily') {
    const res = await tavilySearch(query, { ...options, attempt });
    return { ...res, provider };
  }
  // Reserve the slot before waiting for it, so the next search queues behind.
  const now = Date.now();
  const slot = braveSlotAt(now);
  state.brave.sent.push(slot);
  if (slot > now) await sleep(slot - now);
  const { limits, ...res } = await braveSearch(query, { ...options, attempt });
  noteBraveLimits(limits, Date.now());
  countBraveSearch();
  return { ...res, provider };
}

/** One paid search: choose, take it from the run's allowance, ask, fail over. */
async function paidSearch(query: string, options: WebSearchOptions): Promise<WebSearchResponse> {
  // Keeps both remaining figures fresh for the next choice. Memoised for a
  // minute and never throw.
  void tavilyAccountUsage();
  void refreshBraveSearches();

  const keys = await providerKeys();
  const { order, why } = decideProviders(query, options, keys);
  if (order.length === 0) {
    if (options.provider) throw new Error(`${options.provider === 'brave' ? 'Brave Search' : 'Tavily'} API key not configured`);
    if (!keys.tavily && !keys.brave) throw new Error('No web search provider configured (set a Tavily or Brave Search API key)');
    // Only Brave has a key, and Brave cannot take this one.
    throw new Error('This search is too long for Brave Search (400 characters, 50 words, 6 domains) and no Tavily key is configured');
  }
  // Once a search, whatever retries it takes, and only when one can be made.
  const spend = currentStepSpend();
  if (spend && !(await spend.reservePaidSearch())) throw new AllowanceSpent('paid searches');
  // One provider: try it twice, as search always did.
  const attempts = order.length === 1 ? [order[0], order[0]] : order;

  let lastErr: unknown;
  let nothing: WebSearchResponse | null = null;
  for (let i = 0; i < attempts.length; i++) {
    const provider = attempts[i];
    if (i > 0 && provider === attempts[i - 1]) await sleep(RETRY_DELAY_MS);
    try {
      const res = await ask(provider, query, options, i + 1);
      state.served[provider]++;
      const because: string = provider === order[0] ? why : `${NAME[order[0]]} ${nothing ? 'found nothing' : 'failed'}, so the search moved over`;
      const answer: WebSearchResponse = { ...res, why: `${NAME[provider]}, ${costOf(provider, options.searchDepth)}: ${because}.` };
      if (res.results.length > 0) return answer;
      // Finding nothing is an answer, but the other index may know better: Brave
      // returns none for some long questions that Tavily fills. Only while it is free.
      const other = attempts[i + 1];
      if (!nothing && other && other !== provider && remainingSearches(options.searchDepth)[other] > 0) {
        nothing = answer;
        continue;
      }
      return nothing ?? answer;
    } catch (err) {
      if (options.signal?.aborted || (err as Error)?.name === 'AbortError') throw err;
      lastErr = err;
      noteFailure(provider, err);
      if (i < attempts.length - 1) {
        console.error(`[search] ${provider} search("${query.slice(0, 50)}") failed, trying ${attempts[i + 1]}:`, err instanceof Error ? err.message : err);
      }
    }
  }
  if (nothing) return nothing;
  throw lastErr;
}

/** The same question asked the same way: case, spacing and domain order aside. */
export function searchKey(query: string, o: Omit<WebSearchOptions, 'purpose' | 'signal' | 'fresh'>): string {
  const list = (d?: string[]) => [...(d ?? [])].map((x) => x.toLowerCase()).sort();
  const asked = [
    query.trim().replace(/\s+/g, ' ').toLowerCase(),
    o.maxResults ?? 10,
    o.searchDepth ?? 'basic',
    !!o.includeAnswer,
    o.topic ?? 'general',
    o.days ?? 0,
    list(o.includeDomains),
    list(o.excludeDomains),
    o.provider ?? '',
  ];
  return createHash('sha256').update(JSON.stringify(asked)).digest('hex').slice(0, 32);
}

function freshFor(provider: SearchProvider, o: WebSearchOptions): number {
  if (provider === 'brave') return BRAVE_MEMORY_MS;
  return o.topic === 'news' || (o.days && o.days <= 1) ? NEWS_MEMORY_MS : TAVILY_MEMORY_MS;
}

function hold(key: string, kept: Remembered, ttl: number): void {
  clearTimeout(memory.get(key)?.timer);
  memory.delete(key);
  // The timer, not just the age check, so nothing outlives its window in an idle process.
  const timer = setTimeout(() => memory.delete(key), ttl);
  timer.unref?.();
  memory.set(key, { ...kept, timer });
  while (memory.size > MEMORY_MAX) {
    const [oldest, m] = memory.entries().next().value!;
    clearTimeout(m.timer);
    memory.delete(oldest);
  }
}

async function recall(key: string, options: WebSearchOptions): Promise<Remembered | null> {
  const here = memory.get(key);
  if (here && Date.now() - here.at < freshFor(here.response.provider, options)) return here;
  try {
    const [row] = await db.select().from(appSettings).where(eq(appSettings.key, MEMORY_PREFIX + key));
    const kept = row?.value as Remembered | undefined;
    if (kept?.response?.provider === 'tavily' && Date.now() - kept.at < freshFor('tavily', options)) return kept;
  } catch {
    // No database here, or it is down: search as if for the first time.
  }
  return null;
}

/** Write a Tavily answer where other processes can find it, and clear out stale ones. Never throws. */
async function keep(key: string, kept: Remembered): Promise<void> {
  try {
    await db.transaction(async (tx) => {
      await tx
        .insert(appSettings)
        .values({ key: MEMORY_PREFIX + key, value: kept })
        .onConflictDoUpdate({ target: appSettings.key, set: { value: kept, updatedAt: new Date() } });
      await tx
        .delete(appSettings)
        .where(and(like(appSettings.key, `${MEMORY_PREFIX}%`), lt(appSettings.updatedAt, new Date(Date.now() - TAVILY_MEMORY_MS))));
    });
  } catch {
    // The memory is a saving, not a promise: losing a write costs one search.
  }
}

/** An earlier answer, handed back and written to the ledger at no cost. */
function fromMemory(query: string, options: WebSearchOptions, { response, at }: Remembered): WebSearchResponse {
  recordTavilyCall({
    kind: 'search',
    purpose: options.purpose,
    depth: options.searchDepth ?? 'basic',
    query,
    options: { cached: true, answeredBy: response.provider },
    credits: 0,
    ok: true,
    durationMs: 0,
    resultCount: response.results.length,
    attempt: 1,
  });
  const minutes = Math.round((Date.now() - at) / 60_000);
  const ago = minutes < 1 ? 'a moment ago' : minutes < 120 ? `${minutes} minute${minutes === 1 ? '' : 's'} ago` : `${Math.round(minutes / 60)} hours ago`;
  return { ...structuredClone(response), why: `${NAME[response.provider]}, no charge: the same search was made ${ago}.` };
}

function start(key: string, query: string, options: WebSearchOptions): Shared {
  const abort = new AbortController();
  const shared = { abort, waiting: 0 } as Shared;
  shared.promise = paidSearch(query, { ...options, signal: abort.signal })
    .then((response) => {
      const kept = { at: Date.now(), response: structuredClone(response) };
      hold(key, kept, freshFor(response.provider, options));
      if (response.provider === 'tavily') void keep(key, kept);
      return response;
    })
    .finally(() => {
      if (inFlight.get(key) === shared) inFlight.delete(key);
    });
  // Every waiter may have left; their own promises carry the failure.
  shared.promise.catch(() => {});
  inFlight.set(key, shared);
  return shared;
}

/** Wait for a shared request. It is only cancelled when nobody is left waiting. */
function join(key: string, shared: Shared, signal: AbortSignal | undefined): Promise<WebSearchResponse> {
  shared.waiting++;
  if (!signal) return shared.promise;
  return new Promise((resolve, reject) => {
    const leave = () => {
      if (--shared.waiting === 0) {
        if (inFlight.get(key) === shared) inFlight.delete(key);
        shared.abort.abort(signal.reason);
      }
      reject(signal.reason);
    };
    if (signal.aborted) return leave();
    signal.addEventListener('abort', leave, { once: true });
    shared.promise.then(resolve, reject).finally(() => signal.removeEventListener('abort', leave));
  });
}

export async function search(query: string, options: WebSearchOptions): Promise<WebSearchResponse> {
  options.signal?.throwIfAborted();
  const key = searchKey(query, options);
  if (!options.fresh) {
    const hit = await recall(key, options);
    if (hit) return fromMemory(query, options, hit);
  }
  for (;;) {
    const under = inFlight.get(key);
    const shared = under ?? start(key, query, options);
    try {
      const response = await join(key, shared, options.signal);
      return under ? fromMemory(query, options, { at: Date.now(), response }) : structuredClone(response);
    } catch (err) {
      // The first caller's run had nothing left to spend; this one may have.
      if (under && err instanceof AllowanceSpent && !options.signal?.aborted) continue;
      throw err;
    }
  }
}

/** What the balancer knows right now, for /admin/ops/tavily. Process-local. */
export interface SearchBalancerStatus {
  configured: Record<SearchProvider, boolean>;
  remaining: Record<SearchProvider, number>;
  /** Whether each remaining figure was reported by the provider or is the default guess. */
  reported: Record<SearchProvider, boolean>;
  /** Which provider takes an ordinary search now: 1 for that one, 0 for the other. */
  share: Record<SearchProvider, number>;
  restingUntil: Record<SearchProvider, string | null>;
  restReason: Record<SearchProvider, string | null>;
  braveQuota: (SearchQuota & { at: string | null }) | null;
  /** Free Brave searches a month, and how many are gone by our own ledger (null: not counted yet). */
  braveFree: { limit: number; used: number | null };
  braveBurst: { limit: number; windowSeconds: number };
  servedSinceStart: Record<SearchProvider, number>;
  lastError: Record<SearchProvider, string | null>;
}

export async function searchBalancerStatus(now = Date.now()): Promise<SearchBalancerStatus> {
  const keys = await providerKeys();
  await refreshBraveSearches(now);
  const left = remainingSearches('basic', now);
  const monthly = braveMonthly(now);
  // Everything ordinary goes to one provider at a time, so a share is 1 or 0.
  const first = chooseProviders('a plain search', {}, keys, now)[0];
  const share = { tavily: first === 'tavily' ? 1 : 0, brave: first === 'brave' ? 1 : 0 };
  const tavilyUsage = cachedTavilyAccountUsage();
  const until = (p: SearchProvider) => (state.restUntil[p] > now ? new Date(state.restUntil[p]).toISOString() : null);
  return {
    configured: keys,
    remaining: left,
    reported: { tavily: !!tavilyUsage && tavilyUsage.limit !== null, brave: !!monthly?.limit },
    share,
    restingUntil: { tavily: until('tavily'), brave: until('brave') },
    restReason: { tavily: until('tavily') ? state.restReason.tavily : null, brave: until('brave') ? state.restReason.brave : null },
    braveQuota: monthly
      ? { ...monthly, at: state.brave.monthlyAt ? new Date(state.brave.monthlyAt).toISOString() : null }
      : null,
    braveFree: { limit: BRAVE_FREE_SEARCHES, used: cachedBraveSearches(now) },
    braveBurst: { limit: state.brave.burstLimit, windowSeconds: state.brave.burstWindowMs / 1_000 },
    servedSinceStart: { ...state.served },
    lastError: { ...state.lastError },
  };
}
