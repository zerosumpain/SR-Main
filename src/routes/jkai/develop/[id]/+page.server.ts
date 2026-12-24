import { redirect } from '@sveltejs/kit';
import type { PageServerLoad } from './$types';

// A build's workspace. Its page is the build's own now; the phone, old threads
// and notifications still hold this address.
export const load: PageServerLoad = ({ params }) => {
  throw redirect(308, `/jkai/builds/${encodeURIComponent(params.id)}`);
};
