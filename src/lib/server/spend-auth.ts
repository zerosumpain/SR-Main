import { timingSafeEqual } from 'node:crypto';
import { env } from '$env/dynamic/private';

/**
 * The service credential for ONE endpoint: `POST /api/internal/spend`, the lane
 * SR-Spend uses to read the owner's bank transactions through Main.
 *
 * Main is the one holder of the TrueLayer credential — the bank rotates its
 * refresh token on every exchange, so a second holder breaks the link
 * (reference: the August double-holder outage). The app therefore asks Main,
 * and this token is all it holds. Read-only: it returns normalised
 * transactions, never a credential, and cannot change anything at the bank.
 *
 * Two conditions, both required:
 *
 *  1. The bearer matches SPEND_READ_TOKEN (32+ characters, constant time).
 *     Unset means the door does not exist — no default, no dev fallback.
 *  2. The request did NOT come through Cloudflare. Every request from the
 *     internet reaches this VPS through cloudflared, and Cloudflare sets
 *     CF-Connecting-IP on every one of them; a client cannot remove it. SR-Spend
 *     runs with host networking and calls 127.0.0.1:4173 directly, so its
 *     requests never carry it. A leaked token is therefore still no use from
 *     outside. (Loopback by ADDRESS is no protection here — cloudflared makes
 *     every request look like 127.0.0.1, which is why studio-auth and
 *     invoke-auth say so — but the header is a property of the path taken.)
 */
const MIN_TOKEN_LEN = 32;

export function viaCloudflare(request: Request): boolean {
  return request.headers.has('cf-connecting-ip') || request.headers.has('cf-ray');
}

export function hasSpendReadToken(request: Request): boolean {
  const secret = env.SPEND_READ_TOKEN;
  if (!secret || secret.length < MIN_TOKEN_LEN) return false;
  const header = request.headers.get('authorization') ?? '';
  const provided = header.startsWith('Bearer ') ? header.slice(7) : '';
  // Length-check first: timingSafeEqual throws on unequal buffers. The early
  // return leaks length only, never content.
  if (!provided || provided.length !== secret.length) return false;
  try {
    return timingSafeEqual(Buffer.from(provided), Buffer.from(secret));
  } catch {
    return false;
  }
}
