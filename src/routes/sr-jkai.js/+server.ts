import type { RequestHandler } from './$types';
import { headScript } from '$lib/jkai-head/client';
import { isOwnerRequest } from '$lib/server/owner';

/**
 * jkai's head, for every page of the site and of the apps beside it: the root
 * layout loads it here, the project apps through `/sr-analytics.js`, and Drive,
 * Health, Workflows and Spend by a tag of their own. Reachable by anyone, but
 * only the owner is given anything.
 */
export const GET: RequestHandler = async (event) => {
  const owner = !event.locals.viewingAs && (await isOwnerRequest(event).catch(() => false));
  return new Response(owner ? headScript() : '/* nothing here for you */\n', {
    headers: {
      'content-type': 'text/javascript; charset=utf-8',
      'cache-control': owner ? 'private, max-age=300' : 'private, no-store',
      vary: 'Cookie',
      'x-content-type-options': 'nosniff',
    },
  });
};
