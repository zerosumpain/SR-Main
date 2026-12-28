// Everything jkai keeps an eye on: things to buy (the wish list) and watches.
// Owner only, twice over: the route is in no allow-list so the hook keeps
// everyone else out, and the viewer is checked here in the load and in every
// action. A member holding jkai.daydreams reaches What came of it, never this.

import { error, fail } from '@sveltejs/kit';
import type { Actions, PageServerLoad } from './$types';
import { viewerOf } from '$lib/server/viewer';
import { plainError } from '$lib/daydream/plain-error';
import { errMsg } from '$lib/daydream/types';
import { homeCheckFor } from '$lib/home/presence/checked.server';
import { listMonitors, type MonitorStatus } from '$lib/monitors/monitors.server';
import { addWish, rereadWish } from '$lib/wishlist/add.server';
import { loadWishRows, type WishRow } from '$lib/wishlist/page.server';
import { checkItem } from '$lib/wishlist/sweep.server';
import { deleteItem, getItem, saveItem } from '$lib/wishlist/store.server';
import type { WishStatus } from '$lib/wishlist/types';

const REFUSED = 'This page is the owner\'s.';
const GONE = 'That has gone from the list.';

export const load: PageServerLoad = async (event) => {
  if ((await viewerOf(event)).kind !== 'owner') error(403, REFUSED);
  event.setHeaders({ 'cache-control': 'private, no-store' });
  event.depends('home:checks');
  // Each half loads and fails on its own.
  const [buy, watching, homeCheck] = await Promise.all([
    loadWishRows().then(
      (items) => ({ items, loadError: null as string | null }),
      (err) => {
        console.error('[watches] wish list load failed:', errMsg(err));
        return { items: [] as WishRow[], loadError: plainError(err) };
      },
    ),
    listMonitors().then(
      (monitors) => ({ monitors, loadError: null as string | null }),
      (err) => {
        console.error('[daydream] monitors load failed:', errMsg(err));
        return { monitors: [] as MonitorStatus[], loadError: plainError(err) };
      },
    ),
    // What jkai made of the things to buy, as the home pages show it.
    homeCheckFor('wishlist').catch(() => null),
  ]);
  return { buy, watching, homeCheck };
};

async function ownerAction(event: Parameters<Actions[string]>[0]) {
  if ((await viewerOf(event)).kind !== 'owner') return fail(403, { error: REFUSED });
  return null;
}

const STATUSES: WishStatus[] = ['watching', 'paused', 'bought', 'dropped'];

export const actions: Actions = {
  add: async (event) => {
    const denied = await ownerAction(event);
    if (denied) return denied;
    const form = await event.request.formData();
    const ask = String(form.get('ask') ?? '').trim();
    if (!ask) return fail(400, { error: 'Say what you want.' });
    // A watch is set up through the API by the page's script; without it, do not buy it instead.
    if (form.get('kind') === 'other') return fail(400, { error: 'That was not set up. Reload the page and try again.', ask });
    try {
      const { item, dropped } = await addWish(ask);
      return { added: item.id, dropped };
    } catch (err) {
      return fail(422, { error: err instanceof Error ? err.message : 'Could not add that.', ask });
    }
  },

  check: async (event) => {
    const denied = await ownerAction(event);
    if (denied) return denied;
    const id = String((await event.request.formData()).get('id') ?? '');
    const item = await getItem(id);
    if (!item) return fail(404, { error: GONE });
    const res = await checkItem(item);
    return { checked: item.id, events: res.events, errors: res.errors };
  },

  reread: async (event) => {
    const denied = await ownerAction(event);
    if (denied) return denied;
    const id = String((await event.request.formData()).get('id') ?? '');
    const item = await getItem(id);
    if (!item) return fail(404, { error: GONE });
    try {
      const { dropped } = await rereadWish(item);
      return { reread: item.id, dropped };
    } catch (err) {
      return fail(422, { error: err instanceof Error ? err.message : 'Could not re-read that.', id: item.id });
    }
  },

  status: async (event) => {
    const denied = await ownerAction(event);
    if (denied) return denied;
    const form = await event.request.formData();
    const item = await getItem(String(form.get('id') ?? ''));
    const status = String(form.get('status') ?? '') as WishStatus;
    if (!item) return fail(404, { error: GONE });
    if (!STATUSES.includes(status)) return fail(400, { error: 'Unknown status.' });
    item.status = status;
    await saveItem(item);
    return { moved: item.id };
  },

  remove: async (event) => {
    const denied = await ownerAction(event);
    if (denied) return denied;
    const id = String((await event.request.formData()).get('id') ?? '');
    if (!(await deleteItem(id))) return fail(404, { error: GONE });
    return { removed: id };
  },
};
