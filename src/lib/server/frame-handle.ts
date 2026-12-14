import type { Handle, RequestEvent } from '@sveltejs/kit';
import { FRAME_TICKET_PARAM, verifyFrameTicket } from '$lib/server/frame-ticket';
import { framePolicy, frameRefusalReason, mayOpenForStudio, type FrameDecision } from '$lib/server/frame-policy';
import { isOwnerRequest } from '$lib/server/owner';

/**
 * The studio-preview questions for one request, answered BEFORE the response
 * is built, and kept on `locals` for the header layer to read afterwards.
 *
 * Why before: `event.locals.auth()` (Auth.js) re-issues the session cookie
 * with a fresh expiry, and SvelteKit throws "Cannot use `cookies.set(...)`
 * after the response has been generated" once `resolve()` has returned.
 * `isOwnerRequest` swallows that and answers "not the owner". #1375 asked
 * after `resolve()`, so in production every framed admin page was refused for
 * the owner; on the dev server the same throw fell through to the
 * private-address bypass, which said "owner", so it passed there.
 *
 * Runs after the Auth.js handle (it needs `locals.auth`), and only for an
 * admin path that carries a ticket, so it costs nothing anywhere else.
 */
export function studioFrameHandle(secret: () => string | undefined): Handle {
  return async ({ event, resolve }) => {
    const ticket = event.url.searchParams.get(FRAME_TICKET_PARAM);
    if (mayOpenForStudio(event.url.pathname, !!ticket)) {
      event.locals.studioFrame = {
        ticketValid: verifyFrameTicket(ticket, secret()),
        owner: await isOwnerRequest(event).catch(() => false),
      };
    }
    return resolve(event);
  };
}

/**
 * The framing decision for a request whose response is built. Reads only what
 * `studioFrameHandle` stored: never the session, which cannot be asked now.
 * When a ticketed admin request is refused, logs one line saying why (the
 * path, never the ticket).
 */
export function frameDecisionFor(event: Pick<RequestEvent, 'url' | 'request' | 'locals'>, log: (line: string) => void = console.warn): FrameDecision {
  const checked = event.locals.studioFrame;
  const req = {
    path: event.url.pathname,
    isOwner: checked?.owner ?? false,
    ticketValid: checked?.ticketValid ?? false,
    dest: event.request.headers.get('sec-fetch-dest'),
    site: event.request.headers.get('sec-fetch-site'),
  };
  const decision = framePolicy(req);
  if (event.url.searchParams.has(FRAME_TICKET_PARAM)) {
    const why = frameRefusalReason(req);
    if (why) log(`[frame] refused ${event.url.pathname} for the design studio preview: ${why}`);
  }
  return decision;
}
