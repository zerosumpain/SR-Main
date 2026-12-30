import { redirect } from '@sveltejs/kit';
import type { LayoutServerLoad } from './$types';
import { MOVED_KEY, movedTo } from '$lib/brain/moved';
import { isOwnerRequest } from '$lib/server/owner';
import { getSetting } from '$lib/server/models/settings';
import { SETTINGS_ENABLED_KEY, errMsg } from '$lib/daydream/types';
import { plainError } from '$lib/daydream/plain-error';
import { emptyHubCounts, loadHubCounts } from '$lib/daydream/hub-counts.server';
import { countActiveMonitors } from '$lib/monitors/monitors.server';
import { listItems } from '$lib/wishlist/store.server';

// Owner-gated by hooks (the whole /jkai area is owner-only).
//
// What EVERY room needs and nothing more: the rail badges, the cover's one
// live line, the on/off. COUNT queries plus two pulse reads. A room's own data —
// sixty thought rows, the family trail, a hypothesis board — is loaded by that
// room's `+page.server.ts` and by nothing else, which is the whole reason the
// rooms are routes.
export const load: LayoutServerLoad = async (event) => {
  // Moved into jkai, for him only. The address is read only once it has, so that until then this does not run again for each room.
  const moved = (await getSetting<boolean>(MOVED_KEY).catch(() => null)) === true && (await isOwnerRequest(event));
  if (moved) {
    const to = movedTo(event.url);
    if (to) throw redirect(307, to);
  }
  const [enabled, watches, wishes] = await Promise.all([
    getSetting<boolean>(SETTINGS_ENABLED_KEY).catch(() => null),
    countActiveMonitors().catch((err) => {
      console.error('[daydream] monitors count failed:', errMsg(err));
      return 0;
    }),
    listItems('owner').then(
      (items) => items.filter((i) => i.status === 'watching').length,
      (err) => {
        console.error('[daydream] wish list count failed:', errMsg(err));
        return 0;
      },
    ),
  ]);
  // The Watches tab is both kinds: things to buy, and anything else.
  const activeWatches = watches + wishes;
  try {
    const counts = await loadHubCounts({ activeWatches });
    return { counts, moved, enabled: enabled !== false, hubError: null as string | null };
  } catch (err) {
    console.error('[daydream] hub counts failed:', errMsg(err));
    return { counts: { ...emptyHubCounts(), activeWatches }, moved, enabled: enabled !== false, hubError: plainError(err) };
  }
};
