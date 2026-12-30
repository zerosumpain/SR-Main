import type { PageServerLoad } from './$types';
import { redirect } from '@sveltejs/kit';
import { areaAccess } from '$lib/server/area-scope';

/** The desk is gone; its bookmarks land on the run, which decides who may read it. */
export const load: PageServerLoad = async (event) => {
  await areaAccess(event, 'research');
  throw redirect(308, `/research/${event.params.id}`);
};
