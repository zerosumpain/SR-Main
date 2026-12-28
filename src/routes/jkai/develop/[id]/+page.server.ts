import { redirect } from '@sveltejs/kit';
import type { PageServerLoad } from './$types';

// A build's workspace, from when the site built its own changes. The phone, old
// threads and notifications still hold this address.
export const load: PageServerLoad = () => {
  throw redirect(308, '/jkai/develop');
};
