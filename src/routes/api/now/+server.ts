import { json } from '@sveltejs/kit';
import { loadNow } from '$lib/now/now.server';
import type { RequestHandler } from './$types';

// Public: the figures /now and the landing strip print, for a page left open.
// Aggregates only ($lib/now/now). Thirty seconds at the edge, so a busy page
// is one read, not one per reader.
export const GET: RequestHandler = async () =>
  json(await loadNow(), { headers: { 'cache-control': 'public, max-age=30, s-maxage=30, stale-while-revalidate=120' } });
