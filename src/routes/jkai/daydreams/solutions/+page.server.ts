import { redirect } from '@sveltejs/kit';
import type { PageServerLoad } from './$types';

// Solutions joined "What came of it" on 2026-12-21. Old links and bookmarks
// follow; the browser carries a `#tracker-…` fragment across by itself.
export const load: PageServerLoad = () => {
  throw redirect(308, '/jkai/daydreams/impact');
};
