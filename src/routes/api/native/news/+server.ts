import { favouriteKeysFor } from '$lib/news/favourites';
import type { RequestHandler } from './$types';
import { clampLimit, withNativeAccess } from '$lib/server/native-handler';
import { loadNewsDesk, parseNewsSort, parseNewsView } from '$lib/news/desk';
import { newsCapabilities } from '$lib/news/capabilities.server';
import { deskWire } from '$lib/news/desk-wire';

/**
 * GET /api/native/news — the desk, shaped for a 390pt screen.
 *
 * Same derivation as `/news`, different projection (`$lib/news/desk-wire`, which
 * jkai's front page shares).
 *
 * A member's phone reads the desk as the web gives it to them: their own saved
 * and read stories (keyed on their email, as `newsOwnerKey` keys the web), and
 * none of John's material — no correlations, no kept-in-graph marks, no
 * retained counts (`ownerData`). `can` is the same capability set the web page
 * renders its row actions from, so the phone offers exactly what
 * `/api/native/news/actions` will then accept.
 */
export const GET: RequestHandler = withNativeAccess('news', async (event, identity) => {
  const { url } = event;
  const can = await newsCapabilities(event);
  const view = parseNewsView(url.searchParams.get('view'));
  const desk = await loadNewsDesk({
    view,
    sort: parseNewsSort(url.searchParams.get('sort'), view),
    // The phone's ledger is a scroll, not a table: 40 rows is a long thumb and
    // four wires' worth of fetch. The web desk's 100 is a ceiling for a screen
    // that can show a hundred rows at once.
    limit: clampLimit(url.searchParams.get('limit'), 40, 100),
    force: url.searchParams.has('fresh'),
    ownerKey: identity.ownerEmail,
    ownerData: can.ownerData,
  });

  const saved = await favouriteKeysFor(identity.ownerEmail, [...desk.feed.stories, ...desk.brief.stories].map(s => s.key));
  return deskWire(desk, can, saved);
});
