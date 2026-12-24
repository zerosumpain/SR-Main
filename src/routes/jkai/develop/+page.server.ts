import { redirect } from '@sveltejs/kit';
import { isOwnerRequest } from '$lib/server/owner';
import type { PageServerLoad } from './$types';

// Develop folded into Shipped on 2026-12-24: he asks for a change on
// /releases/work, and every build made here is on /jkai/builds. A member reads
// the builds; the desk is not theirs to open. Not permanent, because it depends
// on who is looking. The backlog, improvement and doctor rooms are still beneath
// this address.
export const load: PageServerLoad = async (event) => {
  const builds = event.url.searchParams.get('tab') === 'archive' || !(await isOwnerRequest(event));
  throw redirect(307, builds ? '/jkai/builds' : '/releases/work');
};
