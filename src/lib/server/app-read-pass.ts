// Main reading a project application's own pages for the owner.
//
// Every application asks Main who a request belongs to (POST
// /api/internal/session): the gateways do, and Wildmind does for itself. So
// Main needs no key to each of them. It signs itself a pass, sends it as the
// cookie the phone's web view uses ($lib/server/app-web-session), and answers
// its own question.
//
// READ ONLY, by the rule the estate already has. The authority answers the
// pass as the owner VIEWING AS himself, and view-as is read-only everywhere: a
// gateway refuses any method but GET, HEAD and OPTIONS, and Wildmind makes the
// caller a viewer. No application had to change, and none can be written to.
//
// The pass is bound to one audience, lasts a minute, is made per request and
// never leaves this machine but for Wildmind's hop over the tailnet. Only the
// audiences in READ_PASS_AUDIENCES take it. Not on it, on purpose: Drive,
// Health, jkai, Workflows and Spend have lanes of their own; Hex is switched
// off (put it here when it runs again); the Spine keeps a part for his browser
// alone; and Scribe Bridge
// holds handwritten work notes that must not go to a model.
import { createHmac, timingSafeEqual } from 'node:crypto';

export const READ_PASS_TTL_S = 60;

export const READ_PASS_AUDIENCES: ReadonlySet<string> = new Set([
  'sr-policy-engine',
  'sr-dfe-data-strategy',
  'sr-data-standard-designer',
  'sr-local-plan-navigator',
  'sr-data-spine',
  'sr-supply-chain-monitor',
  'sr-national-curriculum',
  'sr-airspace',
  'sr-flipper',
  'sr-casebook',
  'sr-linework',
  'sr-wildmind',
]);

const mac = (secret: string, body: string) => createHmac('sha256', secret).update(`app-read-pass:${body}`).digest('base64url');
const b64 = (s: string) => Buffer.from(s, 'utf8').toString('base64url');
const unb64 = (s: string) => Buffer.from(s, 'base64url').toString('utf8');

/** `r1.<audience>.<email>.<expiry ms>.<mac>`: `r1`, so the app session's own `v1` check never reads it. */
export function signReadPass(secret: string, audience: string, email: string, now = Date.now()): string {
  if (!secret) throw new Error('AUTH_SECRET is not set, so no read pass can be signed');
  if (!READ_PASS_AUDIENCES.has(audience)) throw new Error(`no read pass for ${audience}`);
  const body = ['r1', b64(audience), b64(email.trim().toLowerCase()), String(now + READ_PASS_TTL_S * 1000)].join('.');
  return `${body}.${mac(secret, body)}`;
}

/** The owner's email in a pass this server signed for `audience` and that has not run out, or null. */
export function verifyReadPass(secret: string, audience: string, value: string | null | undefined, now = Date.now()): string | null {
  if (!secret || !value || value.length > 1024 || !READ_PASS_AUDIENCES.has(audience)) return null;
  const parts = value.split('.');
  if (parts.length !== 5 || parts[0] !== 'r1') return null;
  const body = parts.slice(0, 4).join('.');
  const expected = Buffer.from(mac(secret, body));
  const given = Buffer.from(parts[4]);
  if (expected.length !== given.length || !timingSafeEqual(expected, given)) return null;
  const expiresAt = Number(parts[3]);
  // The upper bound too: nothing here may be made to last.
  if (!Number.isSafeInteger(expiresAt) || expiresAt <= now || expiresAt > now + READ_PASS_TTL_S * 1000) return null;
  const email = unb64(parts[2]);
  return unb64(parts[1]) === audience && email.includes('@') ? email : null;
}
