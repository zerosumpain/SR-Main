import type { PageServerLoad } from './$types';
import { isShowcase } from '$lib/server/showcase';
import { loadOverview } from './overview.server';

export const load: PageServerLoad = async (event) => {
  // Showcase ($lib/server/showcase): the list of pages their grants open, which
  // needs no data at all. What is waiting, what he uses and what the engines
  // did are the owner's, so nothing is read for anyone else.
  if (await isShowcase(event)) return { overview: null };
  return { overview: await loadOverview() };
};
