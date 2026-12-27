// src/lib/server/models/codex-request.ts
//
// Asking chatgpt.com's Codex endpoints a question: the address, the headers and
// the way past Cloudflare. Nothing here reads a login or a setting, because the
// bridge (packages/jkai-codex-bridge) carries this file too.

export const USAGE_URL = 'https://chatgpt.com/backend-api/codex/usage';

/** The Codex CLI's own user-agent. This request IS that client — the same
 *  host's Codex login asking the endpoint the CLI's own `/status` asks — and
 *  presenting as anything else scores worse at Cloudflare's edge. The version
 *  inside it is cosmetic and need not track the installed SDK. */
const CODEX_CLI_UA = 'codex_cli_rs/0.147.0';

export interface CodexAuth {
  accessToken: string;
  accountId: string | null;
}

/**
 * Cloudflare's bot-management clearance, held between calls.
 *
 * chatgpt.com is behind Cloudflare Bot Management, which challenges a cold
 * request from this process: the first call gets `403` with
 * `cf-mitigated: challenge` and a `__cf_bm` cookie, and the same request
 * carrying that cookie gets `200`. Browsers and the Codex CLI (reqwest, with a
 * cookie jar) never notice because their HTTP clients keep cookies; Node's
 * fetch has no jar, so without this every single call would be a 403.
 *
 * Verified 2026-08-09 across fresh processes — it is reproducible, not a blip.
 * Keeping the cookie means the challenge is paid once per cookie lifetime
 * (~30 min) rather than on every refresh.
 */
let clearanceCookie: string | null = null;

export function clearClearance(): void {
  clearanceCookie = null;
}

/**
 * One request, retried once if Cloudflare challenges it.
 *
 * Deliberately a single retry with no loop: if the cookie we are handed still
 * doesn't satisfy the edge, something has changed and hammering it is the wrong
 * answer — the caller degrades to the last good reading instead.
 */
export async function fetchThroughChallenge(
  headers: Record<string, string>,
  url: string = USAGE_URL,
): Promise<Response> {
  const send = (cookie: string | null) =>
    fetch(url, {
      headers: cookie ? { ...headers, cookie } : headers,
      signal: AbortSignal.timeout(6_000),
    });

  let res = await send(clearanceCookie);
  if (res.status !== 403 || res.headers.get('cf-mitigated') !== 'challenge') return res;

  const issued = res.headers
    .getSetCookie()
    .map((c) => c.split(';')[0])
    .join('; ');
  // Drain the challenge page so the connection can be reused for the retry.
  await res.text().catch(() => undefined);
  if (!issued) return res;

  clearanceCookie = issued;
  res = await send(clearanceCookie);
  // A cookie that is refused is worse than none — drop it so the next refresh
  // starts clean rather than replaying a stale clearance forever.
  if (res.status === 403) clearanceCookie = null;
  return res;
}

/** The headers every chatgpt.com/backend-api/codex call takes. Shared with the
 *  model discovery in ./codex-discovery, which reads the model list the same
 *  way this reads the quota. */
export function codexBackendHeaders(auth: CodexAuth): Record<string, string> {
  const headers: Record<string, string> = {
    authorization: `Bearer ${auth.accessToken}`,
    accept: 'application/json',
    'user-agent': CODEX_CLI_UA,
    originator: 'codex_cli_rs',
  };
  // Optional. Personal accounts answer without it; a workspace login needs it
  // to pick which account's quota is being asked about.
  if (auth.accountId) headers['chatgpt-account-id'] = auth.accountId;
  return headers;
}
