import { redirect } from '@sveltejs/kit';
import type { PageServerLoad } from './$types';

/** The forecast is one page with the patterns it comes from (2026-12-27). */
export const load: PageServerLoad = async () => redirect(308, '/home/people/patterns#forecast');
