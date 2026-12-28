// What the page shows for each thing to buy: its listings, the side-by-side
// comparison and when it is next checked. OWNER ONLY; the callers gate.

import { cadenceMs } from './due';
import { rankOffers } from './sweep.server';
import { listItems, listOffers } from './store.server';
import { compareRows, valueModel } from './value';

const MAX_SHOWN = 40;

export async function loadWishRows(now = new Date()) {
  const items = await listItems('owner');
  return Promise.all(
    items.map(async (item) => {
      const offers = rankOffers(await listOffers(item.id));
      // Every option worth comparing: in budget first, then the over-budget ones being tracked.
      const shown = offers.filter((o) => o.verdict !== 'no').slice(0, MAX_SHOWN);
      return {
        item,
        offers: shown,
        compare: compareRows(shown, item.criteria),
        factors: valueModel(item.criteria).map((f) => ({ label: f.label, weight: f.weight })),
        hidden: offers.filter((o) => o.verdict === 'no').length,
        nextCheckAt: item.lastCheckedAt ? new Date(Date.parse(item.lastCheckedAt) + cadenceMs(item, now)).toISOString() : null,
      };
    }),
  );
}

export type WishRow = Awaited<ReturnType<typeof loadWishRows>>[number];
