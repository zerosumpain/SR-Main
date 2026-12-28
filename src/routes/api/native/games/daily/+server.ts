import { json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { withNativeAccess } from '$lib/server/native-handler';
import { jsonBody } from '$lib/games/api.server';
import { dailyFor, playDaily } from '$lib/games/daily.server';

/**
 * GET /api/native/games/daily — today's word and family question, as this
 * person may see them (`toWire` in `$lib/games/daily`): how the others did is
 * hidden until they have finished, and the answers until they have answered.
 */
export const GET: RequestHandler = withNativeAccess('games', async (_event, identity, role) =>
  dailyFor({ email: identity.ownerEmail, role }),
);

/**
 * POST /api/native/games/daily — `{ date, action: 'guess', word }` or
 * `{ date, action: 'vote', for: playerId }`. Answers with the day after it;
 * 409 when `date` is no longer today.
 */
export const POST: RequestHandler = withNativeAccess('games', async (event, identity, role) => {
  const body = await jsonBody(event.request);
  if (!body) return json({ error: 'Body must be JSON' }, { status: 400 });
  return playDaily({ email: identity.ownerEmail, role }, body);
});
