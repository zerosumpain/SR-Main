import { redirect } from '@sveltejs/kit';
import type { PageServerLoad } from './$types';

// The desk is /releases/work since 2026-12-24: it holds more than pull requests.
export const load: PageServerLoad = ({ url }) => {
  throw redirect(308, `/releases/work${url.search}`);
};
