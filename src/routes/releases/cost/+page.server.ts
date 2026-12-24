import { error } from '@sveltejs/kit';
import { parseConsoleFilters } from '$lib/releases/console';
import { getSpendBand } from '$lib/releases/spend.server';
import { isOwnerRequest } from '$lib/server/owner';
import type { PageServerLoad } from './$types';

/**
 * What the work cost. Owner only: the hook denies this route to anyone else (it
 * is in no public list or access grant), and the 404 here is the second lock,
 * so a future grant on /releases cannot open it by accident. Session titles,
 * costs and pull request numbers are the disclosure.
 */
export const load: PageServerLoad = async (event) => {
  if (!(await isOwnerRequest(event))) throw error(404, 'Not found');
  const { from, to } = parseConsoleFilters(event.url);
  return { spend: await getSpendBand({ from, to }), from, to, today: new Date().toISOString().slice(0, 10) };
};
