import { json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { loadTable } from '$lib/daydream/looks.server';

/** What is on the table this minute, for the page to ask again. Owner-gated by hooks, like the page. */
export const GET: RequestHandler = async () => json(await loadTable(), { headers: { 'cache-control': 'no-store' } });
