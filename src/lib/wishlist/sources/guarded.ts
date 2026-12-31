/**
 * `fetch`, for the wish list's plain GETs: every address here comes from a
 * search result, a feed or a typed link, so it goes through the guarded fetch
 * (public addresses only, checked at each redirect, body capped as it streams).
 */
import { guardedPublicFetch } from '$lib/server/safe-fetch';

const MAX_BYTES = 5 * 1024 * 1024;
const TIMEOUT_MS = 20_000;

export const guardedFetch = (async (input: string | URL, init: { headers?: Record<string, string> } = {}) => {
  const res = await guardedPublicFetch(String(input), {
    headers: init.headers,
    timeoutMs: TIMEOUT_MS,
    maxBytes: MAX_BYTES,
    // Shops bounce through locale and consent addresses.
    maxRedirects: 8,
  });
  // `Response` refuses a body on these, and they carry none worth having.
  const empty = res.status === 204 || res.status === 304;
  return new Response(empty ? null : res.body, { status: res.status, headers: res.headers });
}) as typeof fetch;
