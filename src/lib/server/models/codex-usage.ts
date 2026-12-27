import { readFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { clearClearance, codexBackendHeaders, fetchThroughChallenge, type CodexAuth } from './codex-request';

export { codexBackendHeaders, fetchThroughChallenge, type CodexAuth } from './codex-request';

/**
 * What is left of the ChatGPT subscription that Codex calls bill to.
 *
 * The header can show an OpenRouter figure because OpenRouter sells credit and
 * publishes the balance. A ChatGPT subscription has no balance — it has rate
 * limit WINDOWS, and the only thing that reports them is ChatGPT's own backend,
 * authenticated with the OAuth token `codex login` wrote to ~/.codex/auth.json.
 * There is no platform-API-key path: api.openai.com bills separately and knows
 * nothing about the subscription. That is the same wall that made the bridge
 * necessary — see packages/jkai-codex-bridge.
 *
 * The access token is a 10-day JWT that the Codex CLI refreshes whenever it
 * runs. This deliberately does NOT refresh the token itself: refresh tokens
 * rotate, so a second refresher would race the CLI and could invalidate the
 * login for both.
 *
 * The bridge is asked first. On the VPS the site runs as its own user, which
 * cannot read that file and should not: until 2026-12-27 it tried, got nothing,
 * said nothing, and every cap that depends on this figure stopped working.
 */
export interface CodexRateWindow {
  /** How much of this window is gone, 0–100. */
  usedPercent: number;
  /** Window length in seconds — 18000 is the 5-hour window, 604800 the weekly. */
  windowSeconds: number;
  /** Epoch ms at which the window rolls over, or null when not reported. */
  resetAt: number | null;
}

export interface CodexUsage {
  /** `plus`, `pro`, `team`… as ChatGPT reports it. */
  planType: string | null;
  /** Every window the account actually has, longest-lived last. */
  windows: CodexRateWindow[];
  /** The window nearest its ceiling — the one worth putting in a header. */
  headline: CodexRateWindow | null;
  /** True once a window is exhausted and calls are being refused. */
  limitReached: boolean;
  /** Pay-as-you-go credit on top of the subscription, USD. Null when the
   *  account has none — which is not the same as zero. */
  creditBalanceUsd: number | null;
  /** Epoch ms the figure was fetched — drives the "as of" tooltip. */
  fetchedAt: number;
}

/** Same cadence as ./openrouter-credits.ts: the /jkai layout load runs on every
 *  navigation across the hub, so this is cached in-process rather than hit per
 *  page view. */
const TTL_MS = 60_000;
/** Shorter re-try window after a failure, so a blip doesn't cost a full TTL. */
const FAILURE_TTL_MS = 15_000;

let cached: { value: CodexUsage | null; expiresAt: number } | null = null;
let inflight: Promise<CodexUsage | null> | null = null;

export function clearCodexUsageCache(): void {
  cached = null;
  inflight = null;
  clearClearance();
}

/** Honours CODEX_HOME the way the Codex CLI itself does, so a host that keeps
 *  its login somewhere other than ~/.codex still resolves. */
function authPath(): string {
  const base = process.env.CODEX_HOME || join(homedir(), '.codex');
  return join(base, 'auth.json');
}

export async function readCodexAuth(): Promise<CodexAuth | null> {
  try {
    const raw = await readFile(authPath(), 'utf8');
    const parsed = JSON.parse(raw) as {
      tokens?: { access_token?: string; account_id?: string };
    };
    const accessToken = parsed?.tokens?.access_token;
    if (typeof accessToken !== 'string' || !accessToken) return null;
    return { accessToken, accountId: parsed.tokens?.account_id ?? null };
  } catch {
    // No file at all is the ordinary state on a host where `codex login` has
    // never been run. Not worth a warning on every refresh.
    return null;
  }
}

interface RawWindow {
  used_percent?: number;
  limit_window_seconds?: number;
  reset_at?: number;
}

function toWindow(raw: RawWindow | null | undefined): CodexRateWindow | null {
  if (!raw) return null;
  const usedPercent = Number(raw.used_percent);
  const windowSeconds = Number(raw.limit_window_seconds);
  if (!Number.isFinite(usedPercent) || !Number.isFinite(windowSeconds)) return null;
  // `reset_at` is epoch SECONDS on the wire; everything downstream is ms.
  const resetAtSec = Number(raw.reset_at);
  return {
    usedPercent: Math.max(0, Math.min(100, usedPercent)),
    windowSeconds,
    resetAt: Number.isFinite(resetAtSec) && resetAtSec > 0 ? resetAtSec * 1000 : null,
  };
}

interface RawUsage {
  plan_type?: string;
  rate_limit?: { limit_reached?: boolean; primary_window?: RawWindow | null; secondary_window?: RawWindow | null };
  credits?: { has_credits?: boolean; balance?: string | number };
}

export function parseUsage(body: RawUsage | null): CodexUsage | null {
  const windows = [toWindow(body?.rate_limit?.primary_window), toWindow(body?.rate_limit?.secondary_window)]
    .filter((w): w is CodexRateWindow => w !== null)
    .sort((a, b) => a.windowSeconds - b.windowSeconds);

  // Nothing usable came back — treat it as a failure so the caller keeps the
  // last good reading rather than rendering an empty meter.
  if (windows.length === 0) return null;

  const balance = Number(body?.credits?.balance);
  return {
    planType: typeof body?.plan_type === 'string' ? body.plan_type : null,
    windows,
    // The window nearest its ceiling is the one that will actually stop you,
    // so that is the one a one-line header should carry.
    headline: windows.reduce((worst, w) => (w.usedPercent > worst.usedPercent ? w : worst)),
    limitReached: body?.rate_limit?.limit_reached === true,
    creditBalanceUsd: body?.credits?.has_credits && Number.isFinite(balance) ? balance : null,
    fetchedAt: Date.now(),
  };
}

/** From the bridge, which holds the login. Null when it is not there, or too old to know the question. */
async function fromBridge(): Promise<{ usage: CodexUsage | null; why: string }> {
  try {
    // The bridge may have Cloudflare's challenge to answer, so it gets longer than one request.
    const res = await fetch(`${process.env.CODEX_BRIDGE_URL || 'http://127.0.0.1:5207'}/v1/usage`, { signal: AbortSignal.timeout(14_000) });
    if (!res.ok) return { usage: null, why: `the bridge answered ${res.status}` };
    return { usage: parseUsage((await res.json()) as RawUsage), why: 'the bridge had no windows to report' };
  } catch (err) {
    return { usage: null, why: `the bridge did not answer (${err instanceof Error ? err.message : err})` };
  }
}

/** With this host's own login, where this process can read one. */
async function fromLogin(): Promise<{ usage: CodexUsage | null; why: string }> {
  const auth = await readCodexAuth();
  if (!auth) return { usage: null, why: 'no login here to ask with' };
  try {
    const res = await fetchThroughChallenge(codexBackendHeaders(auth));
    if (!res.ok) return { usage: null, why: res.status === 401 ? 'the login has expired: run `codex login` on this host' : `ChatGPT answered ${res.status}` };
    return { usage: parseUsage((await res.json()) as RawUsage), why: 'ChatGPT had no windows to report' };
  } catch (err) {
    return { usage: null, why: err instanceof Error ? err.message : String(err) };
  }
}

/** Said once each time it goes, and once when it is back: a meter that fails quietly is how the caps were lost. */
let silent = false;

async function fetchUsage(): Promise<CodexUsage | null> {
  const bridge = await fromBridge();
  const got = bridge.usage ? bridge : await fromLogin();
  if (!got.usage && !silent) console.warn(`[codex-usage] cannot read the ChatGPT allowance: ${bridge.why}; ${got.why}`);
  if (got.usage && silent) console.log('[codex-usage] reading the ChatGPT allowance again');
  silent = !got.usage;
  return got.usage;
}

/**
 * Current subscription position, or null when there is no Codex login on this
 * host and nothing has ever been fetched.
 *
 * A failed refresh carries the LAST GOOD figure forward rather than nulling it,
 * for the same reason ./openrouter-credits.ts does: a meter that blanks every
 * time a request times out is worse than one a few minutes stale.
 */
export async function getCodexUsage(): Promise<CodexUsage | null> {
  if (cached && cached.expiresAt > Date.now()) return cached.value;
  if (inflight) return inflight;

  inflight = fetchUsage()
    .then((fresh) => {
      const value = fresh ?? cached?.value ?? null;
      cached = { value, expiresAt: Date.now() + (fresh ? TTL_MS : FAILURE_TTL_MS) };
      return value;
    })
    .catch(() => cached?.value ?? null)
    .finally(() => {
      inflight = null;
    });

  return inflight;
}
