// jkai's mind for his own browser, to keep the page fresh: the same view Core
// reads at /api/platform/jkai/brain. Owner only.
import { error, json } from '@sveltejs/kit';
import { isOwnerRequest } from '$lib/server/owner';
import { loadBrain, sectionsFrom } from '$lib/brain/view.server';
import { BRAIN_SECTIONS } from '$lib/brain/types';
import { outside } from '$lib/today/brain-outside.server';
import type { RequestHandler } from './$types';

export const GET: RequestHandler = async (event) => {
  if (!(await isOwnerRequest(event))) throw error(403, 'owner access required');
  return json(await loadBrain(sectionsFrom(event.url, BRAIN_SECTIONS), outside), { headers: { 'cache-control': 'private, no-store' } });
};
