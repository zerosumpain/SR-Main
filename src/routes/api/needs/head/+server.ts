// GET → { says }: what jkai's head has for him on whatever page he is on
// ($lib/jkai-head). Owner only.
import { error, json } from '@sveltejs/kit';
import { loadHead } from '$lib/jkai-head/head.server';
import { isOwnerRequest } from '$lib/server/owner';
import type { RequestHandler } from './$types';

export const GET: RequestHandler = async (event) => {
  if (!(await isOwnerRequest(event))) throw error(403, 'owner access required');
  return json({ says: await loadHead() }, { headers: { 'cache-control': 'private, no-store' } });
};
