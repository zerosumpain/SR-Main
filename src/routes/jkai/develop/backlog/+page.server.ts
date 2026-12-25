import { redirect } from '@sveltejs/kit';
import { IDEAS, ideaHref } from '$lib/daydream/idea-href';
import { isOwnerRequest } from '$lib/server/owner';
import type { PageServerLoad } from './$types';

// The backlog board became /releases/ideas and a page for each idea on
// 2026-12-24. The phone, old notes and sent messages still hold ?item= links. The
// ideas are the owner's, so a member is sent on to what they can read. Not permanent, because it
// depends on who is looking.
export const load: PageServerLoad = async (event) => {
  if (!(await isOwnerRequest(event))) throw redirect(307, '/jkai/develop');
  const item = event.url.searchParams.get('item')?.trim();
  throw redirect(307, item ? ideaHref(item) : IDEAS);
};
