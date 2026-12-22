import { json } from '@sveltejs/kit';
import { isOwnerRequest } from '$lib/server/owner';
import { loadNavPulse } from '$lib/today/pulse.server';
import type { RequestHandler } from './$types';

// The menu's live words, for the owner: counts and fixed phrases, never a title
// or an error (`$lib/today/pulse`). Owner only twice over: the hook gates every
// /api route, and this checks again, because a member can pass the hook.
const headers = { 'cache-control': 'private, no-store' };

export const GET: RequestHandler = async (event) => {
  if (!(await isOwnerRequest(event))) return json({ places: {} }, { status: 403, headers });
  try {
    return json(await loadNavPulse(), { headers });
  } catch (err) {
    console.error('[nav] pulse unavailable', err);
    return json({ places: {} }, { status: 503, headers });
  }
};
