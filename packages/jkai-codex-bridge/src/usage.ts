/**
 * How much of the ChatGPT allowance is gone, for a caller that cannot ask.
 *
 * Only a process that can read the login can put the question, and on the VPS
 * the site cannot: it runs as its own user. This hands back the figures and
 * nothing else: no token, no account id, no email address.
 */
import { USAGE_URL, codexBackendHeaders, fetchThroughChallenge } from '$lib/server/models/codex-request';
import { getCodexAuth } from './codex-auth';

/** Several callers ask, some every few seconds. */
const TTL_MS = 30_000;
const FAILURE_TTL_MS = 15_000;

export interface UsageFigures {
  plan_type: unknown;
  rate_limit: { limit_reached: boolean; primary_window: unknown; secondary_window: unknown };
  credits: { has_credits: boolean; balance: unknown };
}

const windowOf = (w: any) => (w && typeof w === 'object' ? { used_percent: w.used_percent, limit_window_seconds: w.limit_window_seconds, reset_at: w.reset_at } : null);

/** Field by field, so what ChatGPT adds to its answer later is not passed on. */
export function figuresOf(body: any): UsageFigures {
  return {
    plan_type: body?.plan_type ?? null,
    rate_limit: { limit_reached: body?.rate_limit?.limit_reached === true, primary_window: windowOf(body?.rate_limit?.primary_window), secondary_window: windowOf(body?.rate_limit?.secondary_window) },
    credits: { has_credits: body?.credits?.has_credits === true, balance: body?.credits?.balance ?? null },
  };
}

type Answer = { figures: UsageFigures; error?: undefined } | { figures?: undefined; error: string };
let held: { answer: Answer; until: number } | null = null;
let asking: Promise<Answer> | null = null;

async function ask(): Promise<Answer> {
  try {
    const auth = await getCodexAuth();
    let res = await fetchThroughChallenge(codexBackendHeaders(auth), USAGE_URL);
    // The token was refused before its time: name it, which is what makes a new one be fetched.
    if (res.status === 401) res = await fetchThroughChallenge(codexBackendHeaders(await getCodexAuth({ rejectedToken: auth.accessToken })), USAGE_URL);
    return res.ok ? { figures: figuresOf(await res.json()) } : { error: `ChatGPT answered ${res.status}` };
  } catch (err) {
    return { error: err instanceof Error ? err.message.slice(0, 200) : 'could not ask' };
  }
}

export function readUsage(): Promise<Answer> {
  if (held && held.until > Date.now()) return Promise.resolve(held.answer);
  asking ??= ask()
    .then((answer) => {
      held = { answer, until: Date.now() + (answer.figures ? TTL_MS : FAILURE_TTL_MS) };
      return answer;
    })
    .finally(() => (asking = null));
  return asking;
}

export function __forgetUsage(): void {
  held = null;
  asking = null;
}
