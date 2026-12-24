import type { RequestHandler } from './$types';
import { withDevice } from '$lib/server/native-handler';
import { forPhone } from '$lib/today/waiting';
import { loadWaiting } from '$lib/today/waiting.server';

/**
 * GET /api/native/waiting: everything that wants an answer from the owner, in
 * one list, each with the answers it takes (`$lib/today/waiting`).
 *
 *   → { count, items, moreIdeas, missing }
 *
 * `count` is what is held up; ideas are on the list and never in the count.
 * `?ideas=` asks for more of them, and `?held=1` for none: only what is held
 * up, quickly, for the app's front page. A source that could not be read is
 * named in `missing`, so the phone never says "nothing" when it does not know.
 */
export const GET: RequestHandler = withDevice(async ({ url }) => {
  if (url.searchParams.get('held') === '1') return forPhone(await loadWaiting({ held: true }));
  const ideas = Number(url.searchParams.get('ideas'));
  return forPhone(await loadWaiting(Number.isFinite(ideas) && ideas > 0 ? { ideas } : {}));
});
