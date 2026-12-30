/** Sunday's round-up, as it was put together. */

import { error, json } from '@sveltejs/kit';
import { isOwnerRequest } from '$lib/server/owner';
import { loadRoundUpPage } from '$lib/brain/notes.server';
import type { RequestHandler } from './$types';

export const GET: RequestHandler = async (event) => {
  if (!(await isOwnerRequest(event))) throw error(403, 'Forbidden');
  const page = await loadRoundUpPage();
  return page ? json(page, { headers: { 'cache-control': 'no-store' } }) : json({ error: 'There has not been a round-up yet.' }, { status: 404 });
};
