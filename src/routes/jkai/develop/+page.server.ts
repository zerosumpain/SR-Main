import { redirect } from '@sveltejs/kit';
import { isOwnerRequest } from '$lib/server/owner';
import type { PageServerLoad } from './$types';

// Only an address now. He asks for a change on /releases/work; a member reads
// the improvement room. Not permanent, because it depends on who is looking.
export const load: PageServerLoad = async (event) => {
  throw redirect(307, (await isOwnerRequest(event)) ? '/releases/work' : '/jkai/develop/improvement');
};
