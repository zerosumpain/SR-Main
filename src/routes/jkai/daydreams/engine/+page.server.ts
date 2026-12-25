import { redirect } from '@sveltejs/kit';
import type { PageServerLoad } from './$types';

// The old engine room was retired with the engine it showed (spec
// 2026-09-25-daydream-simplify, P4). The tab called Engine is /working now, so
// that is where the address goes. The query is dropped on
// purpose: the feed reads `?tab=`/`?rate=`/`?open=` as legacy links and
// would bounce straight back here.
export const load: PageServerLoad = () => {
  throw redirect(308, '/jkai/daydreams/working');
};
