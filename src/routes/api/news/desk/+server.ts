import { json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { sharedStories } from '$lib/daydream/news/news.server';
import { newsCapabilities } from '$lib/news/capabilities.server';
import { loadNewsDesk, parseNewsSort, parseNewsView } from '$lib/news/desk';
import { deskWire } from '$lib/news/desk-wire';
import { favouriteKeysFor, newsOwnerKey } from '$lib/news/favourites';
import { clampLimit } from '$lib/server/native-handler';

/**
 * GET /api/news/desk?view=top|new|for-you&limit=N — the news desk for the
 * signed-in browser, for jkai's front page. What `/api/native/news` sends the
 * phone, plus `why` on each story (up to three names it matched) and `shared`:
 * the stories daydream has written a note on this week (John's alone).
 *
 * Gated by `news:self` in the catalogue, as `/news` is. A member gets the wire,
 * their own saved and read, and none of John's material.
 */
export const GET: RequestHandler = async (event) => {
  const can = await newsCapabilities(event);
  const asked = parseNewsView(event.url.searchParams.get('view'));
  const view = asked === 'new' || asked === 'for-you' ? asked : 'top';
  const ownerKey = await newsOwnerKey(event.locals);
  const desk = await loadNewsDesk({
    view,
    sort: parseNewsSort(null, view),
    limit: clampLimit(event.url.searchParams.get('limit'), 40, 100),
    force: false,
    ownerKey,
    ownerData: can.ownerData,
  });
  const [saved, shared] = await Promise.all([
    favouriteKeysFor(ownerKey, desk.feed.stories.map((s) => s.key)),
    can.ownerData
      ? sharedStories().catch((err: unknown) => {
          console.error('[news] shared notes not read:', err instanceof Error ? err.message : err);
          return [];
        })
      : [],
  ]);
  const wire = deskWire(desk, can, saved);
  return json(
    { ...wire, stories: wire.stories.map((s) => ({ ...s, why: s.correlation?.names ?? [] })), shared },
    { headers: { 'cache-control': 'private, no-store' } },
  );
};
