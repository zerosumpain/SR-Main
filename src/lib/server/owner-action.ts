// "Did the owner, on this site's own page, ask for this?" — for the few actions
// that ship or stop code: merge, close, roll back, and his answer to an idea.
//
// Stricter than `isOwnerRequest` in three ways:
//  - ONE person. AUTH_ALLOWED_EMAILS may one day hold a second owner; these
//    actions stay with the first address on it.
//  - A signed-in session, with no development bypass of its own.
//  - Sent by this origin. The session cookie is SameSite=Lax, and every
//    subdomain is the same SITE, so a page on another subdomain could otherwise
//    post here with it. SvelteKit's own check covers form content types only.
//
// What it cannot tell apart: a script served from this same origin, such as an
// application the gateway mounts under /projects. Only people he trusts with
// this button may be able to publish one.
import { error } from '@sveltejs/kit';
import { getOwnerEmails } from './access';

interface OwnerActionEvent {
  locals: Pick<App.Locals, 'auth'>;
  request: Request;
  url: URL;
}

/** Throws 401 or 403 unless it is him. Returns his address, for the log. */
export async function requireOwnerAction(event: OwnerActionEvent): Promise<string> {
  const [him] = getOwnerEmails();
  const session = await event.locals.auth().catch(() => null);
  const email = session?.user?.email?.trim().toLowerCase();
  if (!him || !email) throw error(401, 'unauthorized');
  if (email !== him) throw error(403, 'Only the owner can do this.');

  const h = event.request.headers;
  const site = h.get('sec-fetch-site');
  if (h.get('origin') !== event.url.origin || (site && site !== 'same-origin')) throw error(403, 'This has to be done from the site itself.');
  if (!/^application\/json\b/i.test(h.get('content-type') ?? '')) throw error(415, 'application/json only');
  return email;
}
