import { json } from '@sveltejs/kit';
import { env } from '$env/dynamic/private';
import { sessionCaller, browserSessionEmail } from '$lib/server/session-introspection';
import { isOwnerEmail, isEmailAllowedToSignIn } from '$lib/server/access';
import { verifyViewAs } from '$lib/server/view-as';
import { DRIVE_AUDIENCE, driveClaimsFor } from '$lib/server/session-claims';
import { projectAccessWithShare, projectKeyForAudience, type ShareAttribution } from '$lib/projects/access-claim';
import { readShareVisit } from '$lib/shares/visitor';
import { appWebSessionCookie, verifyAppWebSession } from '$lib/server/app-web-session';
import { verifyReadPass } from '$lib/server/app-read-pass';
import { isDeviceLive } from '$lib/server/native-auth';
import type { RequestHandler } from './$types';

export const POST: RequestHandler = async ({ request }) => {
  const headers = { 'cache-control': 'private, no-store' };
  const audience = request.headers.get('x-sr-session-audience');
  const bearer = request.headers.get('authorization')?.match(/^Bearer (.+)$/)?.[1] ?? '';
  if (!sessionCaller(audience, bearer, env.SESSION_INTROSPECTION_KEYS)) return json({ error: 'Unauthorised' }, { status: 401, headers });
  if (!env.AUTH_SECRET) return json({ error: 'Session authority unavailable' }, { status: 503, headers });
  const cookie = request.headers.get('cookie') ?? '';
  if (cookie.length > 32768) return json({ error: 'Cookie too large' }, { status: 400, headers });
  const sessionEmail = (await browserSessionEmail(cookie, env.AUTH_SECRET)) ?? (await appSessionEmail(audience as string, cookie, env.AUTH_SECRET));
  // Main reading an app's pages for the owner ($lib/server/app-read-pass). Only
  // when nobody is signed in, only an owner, and always answered as view-as,
  // which is what makes it read-only at the app's door.
  const passEmail = sessionEmail ? null : verifyReadPass(env.AUTH_SECRET, audience as string, appWebSessionCookie(cookie));
  const reader = passEmail && isOwnerEmail(passEmail) ? passEmail : null;
  const asked = sessionEmail ?? reader;
  const email = asked && (await isEmailAllowedToSignIn(asked)) ? asked : null;
  let viewingAs: string | null = email ? reader : null;
  if (email && !reader) {
    const value = cookie.split(';').map(x => x.trim()).find(x => x.startsWith('sr_view_as='))?.slice(11);
    const candidate = isOwnerEmail(email) ? verifyViewAs(env.AUTH_SECRET, email, value) : null;
    viewingAs = candidate && await isEmailAllowedToSignIn(candidate.email) ? candidate.email : null;
  }

  // Claims about the EFFECTIVE person, which the gateway signs alongside the
  // email it signs ($lib/server/session-claims). Each goes only to the
  // audience that serves it, decided from the authenticated audience.
  const effective = viewingAs ?? email;
  const claims: Record<string, unknown> = {};
  // For the gateway's analytics tag alone, outside the claims it signs.
  let share: ShareAttribution | null = null;
  const projectKey = projectKeyForAudience(audience as string);
  if (projectKey) {
    const fromUrl = request.headers.get('x-sr-session-share');
    // Who is asking, hashed and labelled here; counted only if it is a share,
    // and never when it is the owner, whoever they are viewing as.
    const visit = readShareVisit(request.headers, env.AUTH_SECRET);
    const count = !(email && isOwnerEmail(email));
    try {
      const decided = await projectAccessWithShare(projectKey, effective, { fromUrl: fromUrl && fromUrl.length <= 512 ? fromUrl : null, cookie, visit, count });
      claims.project = decided.claim;
      share = decided.attribution;
    } catch (err) {
      // Not "none": a database outage must not read as "this project is private".
      console.warn(`[session] project access for ${projectKey} failed: ${(err as Error).message}`);
      return json({ error: 'Session authority unavailable' }, { status: 503, headers });
    }
  }
  if (audience === DRIVE_AUDIENCE && effective) {
    try {
      Object.assign(claims, await driveClaimsFor(effective));
    } catch (err) {
      // Fail closed for members only: no claim is no member. The owner's drive
      // is decided by Drive's own allow-list and is unaffected.
      console.warn(`[session] drive claims failed: ${(err as Error).message}`);
    }
  }
  // `analytics` is read by the gateway and never signed or forwarded: which
  // link opened the page (its id prefix and the owner's label, never the
  // token), so Umami can attribute the visit. A gateway that predates it
  // ignores it.
  return json({ email, viewingAs, claims, ...(share ? { analytics: { share } } : {}) }, { headers });
};

/**
 * The owner behind the iPhone app's web-view cookie ($lib/server/app-web-session),
 * when there is no browser session: signed for this audience, unexpired, from a
 * phone still paired, and still an owner's. No view-as rides on it.
 */
async function appSessionEmail(audience: string, cookie: string, secret: string): Promise<string | null> {
  const session = verifyAppWebSession(secret, audience, appWebSessionCookie(cookie));
  if (!session || !isOwnerEmail(session.email)) return null;
  return (await isDeviceLive(session.deviceId, session.email)) ? session.email : null;
}
