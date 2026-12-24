import { redirect } from '@sveltejs/kit';
import type { PageServerLoad } from './$types';

// Asking for a change happens on /releases/work.
export const load: PageServerLoad = () => {
  throw redirect(308, '/releases/work');
};
