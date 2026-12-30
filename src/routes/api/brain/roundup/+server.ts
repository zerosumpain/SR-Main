/** Sunday's round-up, as it was put together, and what is being kept for the next one. */

import { error, json } from '@sveltejs/kit';
import { isOwnerRequest } from '$lib/server/owner';
import { loadRoundUpPage } from '$lib/brain/notes.server';
import type { RequestHandler } from './$types';

export const GET: RequestHandler = async (event) => {
  if (!(await isOwnerRequest(event))) throw error(403, 'Forbidden');
  return json(await loadRoundUpPage(), { headers: { 'cache-control': 'no-store' } });
};
