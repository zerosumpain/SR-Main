import { createHmac, randomBytes } from 'node:crypto';
import { secretsMatch } from '$lib/server/secrets';

/**
 * A short-lived capability that lets the design studio show an admin page in
 * its preview frame.
 *
 * Admin pages refuse to be framed (`frame-ancestors 'none'`, see
 * `$lib/server/frame-policy`). The studio, which is itself an owner-only admin
 * page, mints one of these in its server load and puts it in the preview's
 * URL; `hooks.server.ts` then lets that one response be framed by this origin,
 * and only when the request is also the owner's and the browser says it is a
 * same-origin iframe load.
 *
 * Same shape as `preview-ticket` and `vnc-ticket`: HMAC-SHA256 under
 * `AUTH_SECRET` over a purpose, an expiry and a random nonce, compared in
 * constant time. What it is safe to have in a URL:
 *
 *  - It authenticates nothing. The owner's session is checked on the same
 *    request, so a ticket without the owner's cookies opens nothing.
 *  - It only relaxes framing, and only to this origin. Content that runs here
 *    with an opaque origin (generated apps, rendered web pages, Drive files)
 *    fails `frame-ancestors 'self'` whatever URL it holds.
 *  - It expires in minutes, and the response it opens is sent with
 *    `Referrer-Policy: no-referrer`, so the page cannot pass it on.
 */
export { FRAME_TICKET_PARAM } from '$lib/constants/frame-ticket-param';
export const FRAME_TICKET_TTL_SECONDS = 10 * 60;

const PURPOSE = 'studio-frame';

function signature(secret: string, purpose: string, payload: string): string {
  // The purpose is inside the signed material, so a ticket minted for anything
  // else (or a signature lifted from another helper) never verifies here.
  return createHmac('sha256', secret).update(`${purpose}.${payload}`, 'utf8').digest('hex');
}

/** Mint a ticket. Throws rather than returning an unsigned one. */
export function issueFrameTicket(secret: string, nowMs = Date.now(), purpose = PURPOSE): string {
  if (!secret) throw new Error('AUTH_SECRET is required to issue a frame ticket');
  const expires = Math.floor(nowMs / 1000) + FRAME_TICKET_TTL_SECONDS;
  const payload = `${expires}.${randomBytes(16).toString('hex')}`;
  return `${payload}.${signature(secret, purpose, payload)}`;
}

export function verifyFrameTicket(ticket: string | null | undefined, secret: string | undefined, nowMs = Date.now()): boolean {
  if (!ticket || !secret) return false;
  const match = /^(\d{10})\.([a-f0-9]{32})\.([a-f0-9]{64})$/.exec(ticket);
  if (!match) return false;
  const expires = Number(match[1]);
  const now = Math.floor(nowMs / 1000);
  // The upper bound rejects a ticket minted with a longer life than this code
  // issues, as the other tickets do.
  if (!Number.isSafeInteger(expires) || expires < now || expires > now + FRAME_TICKET_TTL_SECONDS) return false;
  return secretsMatch(signature(secret, PURPOSE, `${match[1]}.${match[2]}`), match[3]);
}
