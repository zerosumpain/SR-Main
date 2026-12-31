import type { PageServerLoad } from './$types';
import { redirect } from '@sveltejs/kit';

/** The run's page lives at /research/<id>. */
export const load: PageServerLoad = async ({ params }) => {
  throw redirect(308, `/research/${params.id}`);
};
