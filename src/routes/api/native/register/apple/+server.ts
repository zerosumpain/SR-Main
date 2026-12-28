import { json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { env } from '$env/dynamic/private';
import { rateLimit } from '$lib/server/rate-limit';
import { clientKey } from '$lib/server/public-request-guard';
import { isPairCodeHash, mintPairIdentity } from '$lib/server/pair-identity';
import { isOwnerEmail } from '$lib/server/access';
import { createPairingCode } from '$lib/server/native-auth';
import { notifyOwner } from '$lib/server/notify';
import { canonicalEmail, ensureAppRequest, verifyAppleIdentityToken } from '$lib/server/registration';

/**
 * POST /api/native/register/apple { identityToken, nonce, name?, confirm? } — Sign
 * in with Apple from the app's Welcome screen. Answers `{ code }`, a one-time
 * pairing code the phone redeems at /api/native/pair like any other — or, with
 * `confirm`, `{ identity }` for the scanned code it names.
 *
 * Unauthenticated, like /api/native/pair, so it carries its own ceiling per
 * address. What makes it safe is the token: signed by Apple for THIS app
 * (`aud` is the bundle id) with an email Apple vouches for, checked against
 * Apple's keys ($lib/server/registration). The person is recorded as a
 * request for the owner, exactly as a Google sign-in is; someone already
 * allowed is simply connected, the owner included: see below.
 */
export const POST: RequestHandler = async ({ request, getClientAddress }) => {
  // Per visitor, not per socket — see /api/native/pair.
  const limit = rateLimit(`native-register:${clientKey({ request, getClientAddress })}`, { capacity: 6, refillPerSecond: 0.02 });
  if (!limit.allowed) return json({ error: 'Too many attempts. Wait a minute and try again.' }, { status: 429 });

  let body: { identityToken?: unknown; name?: unknown; nonce?: unknown; confirm?: unknown };
  try {
    body = await request.json();
  } catch {
    return json({ error: 'That sign-in did not arrive.' }, { status: 400 });
  }
  const token = typeof body.identityToken === 'string' ? body.identityToken : '';
  if (!token || token.length > 8192) return json({ error: 'That sign-in did not arrive.' }, { status: 400 });

  const nonce = typeof body.nonce === 'string' ? body.nonce.slice(0, 200) : '';
  const identity = await verifyAppleIdentityToken(token, { nonce }).catch((err) => {
    console.error('[native/register/apple] verify failed:', err);
    return null;
  });
  if (!identity) return json({ error: 'Apple could not confirm that sign-in. Try again.' }, { status: 401 });

  // A relay address whose Google address was linked is that person now.
  const email = await canonicalEmail(identity.email);
  // `confirm`: the hash of a code the app has scanned. Not a registration —
  // the answer is who signed in, for that one code (/api/native/pair checks
  // it is theirs). The owner included: it opens nothing by itself.
  if (isPairCodeHash(body.confirm)) {
    return json({ identity: mintPairIdentity(email, body.confirm, env.AUTH_SECRET ?? '') });
  }
  // The owner's phone opens every owner route, so it takes the owner's own
  // address, shared and vouched for by Apple in this token: an alias on the
  // allow-list is a database row, and may not stand in for them. The Google
  // path still refuses the owner (/welcome/app/finish): there a page could
  // walk their signed-in browser through it. Here the token is made by the
  // system sheet for this app alone and is bound to the app's nonce.
  // The owner is told each time, on whatever devices they already have.
  if (isOwnerEmail(email)) {
    if (!isOwnerEmail(identity.email)) {
      return json({ error: 'Choose “Share My Email” to connect the owner’s iPhone, or pair it from the website.' }, { status: 403 });
    }
    const { code } = await createPairingCode(email);
    await notifyOwner({
      category: 'access',
      title: 'Your iPhone app was signed in with Apple',
      body: 'If this was not you, revoke the newest phone under Devices.',
      url: '/admin/access/devices',
      severity: 'info',
    }).catch((err) => console.error('[native/register/apple] notify failed:', err));
    return json({ code });
  }
  const name = typeof body.name === 'string' ? body.name : null;
  await ensureAppRequest({ email, name, via: 'apple' });
  const { code } = await createPairingCode(email);
  return json({ code });
};
