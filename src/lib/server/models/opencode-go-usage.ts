/**
 * How much of the OpenCode Go allowance is gone.
 *
 * `GET /v1/usage` reports three windows for the KEY: a rolling five hours, a
 * week and a month. It counts everything that uses the key, so the figures
 * include Wildmind as well as this site. Reading it spends nothing, which is
 * why the key test on /admin/connections/credentials uses it too.
 */
import type { OpencodeGoUsageView, OpencodeGoWindow, OpencodeGoWindowId } from '$lib/llm/opencode-go-meter';
import { getOpencodeApiKey, getOpencodeGoBaseUrl, OPENCODE_USER_AGENT } from './opencode-go-key';

export interface OpencodeGoReading {
  /** A key is saved, or set in the environment. */
  configured: boolean;
  /** The last good reading, however old. Null when there has never been one. */
  usage: OpencodeGoUsageView | null;
  /** Why the latest attempt failed, in words fit for the page. */
  problem: string | null;
}

/** Same cadence as the other balances: the /jkai layout asks on every page. */
const TTL_MS = 60_000;
const FAILURE_TTL_MS = 15_000;

/** `key` is kept so that a new key never shows the old one's figures. */
let cached: { key: string; reading: OpencodeGoReading; expiresAt: number } | null = null;
let inflight: { key: string; promise: Promise<OpencodeGoReading> } | null = null;

export function clearOpencodeGoUsageCache(): void {
  cached = null;
  inflight = null;
}

const WINDOW_IDS: readonly OpencodeGoWindowId[] = ['rolling', 'weekly', 'monthly'];

/** Null when the body is not the shape we know, rather than three zeros. */
export function parseOpencodeGoUsage(body: unknown, now: number): OpencodeGoUsageView | null {
  const usage = (body as { usage?: Record<string, unknown> } | null)?.usage;
  if (!usage || typeof usage !== 'object') return null;
  const windows: OpencodeGoWindow[] = [];
  for (const id of WINDOW_IDS) {
    const w = usage[id] as { status?: unknown; percent?: unknown; resetsAt?: unknown } | undefined;
    if (!w || typeof w.percent !== 'number' || !Number.isFinite(w.percent)) continue;
    const reset = typeof w.resetsAt === 'string' ? Date.parse(w.resetsAt) : NaN;
    windows.push({
      id,
      usedPercent: Math.max(0, Math.min(100, w.percent)),
      resetAt: Number.isFinite(reset) ? reset : null,
      limitReached: w.status === 'rate-limited',
    });
  }
  return windows.length > 0 ? { windows, fetchedAt: now } : null;
}

function problemFor(status: number): string {
  if (status === 401) return 'OpenCode does not recognise this key.';
  if (status === 403) return 'OpenCode knows this key, but it has no Go subscription.';
  if (status === 429) return 'OpenCode is refusing requests for the moment.';
  return `OpenCode answered ${status}.`;
}

async function read(key: string): Promise<{ usage: OpencodeGoUsageView | null; problem: string | null }> {
  try {
    const res = await fetch(`${getOpencodeGoBaseUrl()}/v1/usage`, {
      headers: { Authorization: `Bearer ${key}`, accept: 'application/json', 'User-Agent': OPENCODE_USER_AGENT },
      signal: AbortSignal.timeout(6_000),
    });
    if (!res.ok) {
      console.warn(`[opencode-go] usage returned ${res.status}`);
      return { usage: null, problem: problemFor(res.status) };
    }
    const usage = parseOpencodeGoUsage(await res.json(), Date.now());
    return { usage, problem: usage ? null : 'OpenCode answered in a form this site does not understand.' };
  } catch (err) {
    console.warn('[opencode-go] usage failed:', err instanceof Error ? err.message : err);
    return { usage: null, problem: 'OpenCode could not be reached.' };
  }
}

/** `fresh` skips the cache, for the key test and after a refused call. */
export async function getOpencodeGoUsage(opts: { fresh?: boolean } = {}): Promise<OpencodeGoReading> {
  const key = await getOpencodeApiKey();
  if (!key) return { configured: false, usage: null, problem: null };

  const known = cached?.key === key ? cached : null;
  if (!opts.fresh && known && known.expiresAt > Date.now()) return known.reading;
  if (inflight?.key === key) return inflight.promise;

  const promise = read(key)
    .then(({ usage, problem }) => {
      const reading = { configured: true, usage: usage ?? known?.reading.usage ?? null, problem };
      cached = { key, reading, expiresAt: Date.now() + (usage ? TTL_MS : FAILURE_TTL_MS) };
      return reading;
    })
    .finally(() => {
      inflight = null;
    });
  inflight = { key, promise };
  return promise;
}
