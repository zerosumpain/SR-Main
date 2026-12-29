import type { PageServerLoad } from './$types';
import { newsOwnerKey } from '$lib/news/favourites';
import { loadNewsDesk, parseNewsSort, parseNewsView } from '$lib/news/desk';
import { normalizeNewsLimit } from '$lib/news/sources';
import { newsCapabilities } from '$lib/news/capabilities.server';
import { notesOn } from '$lib/daydream/news/article';
import { loadTaste, topicList } from '$lib/news/taste.server';
import { sharedStories } from '$lib/daydream/news/news.server';

// The desk itself lives in `$lib/news/desk` — the iPhone app is a second reader
// of it, and the two must keep printing the same counts. This loader is now
// only the URL contract: which view, which sort, how many, and force.
//
// `StoryCorrelation` moved there with it and is deliberately NOT re-exported:
// a `+page.server.ts` may only export `load` and SvelteKit's own route options,
// and the postbuild `analyse` step fails the build on anything else. Import it
// from `$lib/news/desk`.

export const load: PageServerLoad = async (event) => {
  const { url, locals } = event;
  const view = parseNewsView(url.searchParams.get('view'));
  const can = await newsCapabilities(event);
  // Top is a ranking, so on this page it opens as one (John, 2026-12-22). The
  // phone asks with its own default, which `parseNewsSort` keeps.
  const asked = url.searchParams.get('sort') ?? (view === 'top' ? 'points' : null);
  const ownerKey = await newsOwnerKey(locals);
  const desk = await loadNewsDesk({
    view,
    sort: parseNewsSort(asked, view),
    limit: normalizeNewsLimit(url.searchParams.get('limit')),
    force: url.searchParams.has('fresh'),
    ownerKey,
    ownerData: can.ownerData,
  });
  // Which of these daydream has written a note on. His alone, and never worth failing the desk for.
  const shared = can.ownerData ? await sharedStories().catch(() => []) : [];
  // After the desk, so the counts beside each topic are of the wires it just gathered.
  const topics = await topicList(await loadTaste(ownerKey));
  return { ...desk, can, topics, notes: notesOn(desk.feed.stories, shared) };
};
