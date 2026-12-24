import { redirect } from '@sveltejs/kit';
import { IDEAS } from '$lib/daydream/idea-href';
import type { PageServerLoad } from './$types';

// What the daily review suggests for the site is with every other idea since 2026-12-24.
export const load: PageServerLoad = () => {
  throw redirect(308, IDEAS);
};
