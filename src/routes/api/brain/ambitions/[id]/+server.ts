/** One ambition's page: where it stands, what has happened, what is next. */

import { error, json } from '@sveltejs/kit';
import { isOwnerRequest } from '$lib/server/owner';
import { openAmbitionPage } from '$lib/brain/ambitions.server';
import type { RequestHandler } from './$types';

export const GET: RequestHandler = async (event) => {
  if (!(await isOwnerRequest(event))) throw error(403, 'Forbidden');
  const page = await openAmbitionPage(event.params.id);
  return page ? json(page, { headers: { 'cache-control': 'no-store' } }) : json({ error: 'That ambition is not there.' }, { status: 404 });
};
