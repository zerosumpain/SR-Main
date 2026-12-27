// src/lib/today/standing.ts
//
// What jkai is keeping an eye on, as one short list: things to buy, watches,
// workflows on a schedule and daydream's own looks. PURE: the order, the cap
// and the words. `standing.server.ts` reads.

import { londonDay } from '$lib/daydream/format';
import { formatPence } from '$lib/wishlist/match';

export interface StandingItem {
  id: string;
  kind: 'buy' | 'watch' | 'workflow' | 'look';
  title: string;
  state: 'on' | 'paused' | 'failed';
  nextAt: string | null;
  lastAt: string | null;
  /** One short plain phrase about what has turned up, or null. */
  found: string | null;
  href: string;
}

export interface Standing {
  items: StandingItem[];
  more: number;
  href: string;
}

export const STANDING_HREF = '/jkai/daydreams/watches';
export const STANDING_LIMIT = 12;

/** Failed first, then soonest next; one with no next time goes last. */
export function toStanding(all: readonly StandingItem[]): Standing {
  const at = (i: StandingItem) => (i.nextAt ? Date.parse(i.nextAt) : Infinity);
  const items = [...all].sort(
    (a, b) => Number(b.state === 'failed') - Number(a.state === 'failed') || (at(a) === at(b) ? a.title.localeCompare(b.title) : at(a) - at(b)),
  );
  return { items: items.slice(0, STANDING_LIMIT), more: Math.max(0, items.length - STANDING_LIMIT), href: STANDING_HREF };
}

/** For a product watched for price: what it costs now. For a hunt: how many meet every ask. */
export function buyFound(kind: 'track' | 'hunt', offers: ReadonlyArray<{ verdict: string; pricePence: number; perPerson?: boolean }>): string | null {
  const matches = offers.filter((o) => o.verdict === 'match');
  if (!matches.length) return null;
  const cheapest = matches.reduce((a, b) => (b.pricePence < a.pricePence ? b : a));
  const low = `${formatPence(cheapest.pricePence)}${cheapest.perPerson ? ' a person' : ''}`;
  if (kind === 'track') return `Now ${low}`;
  return matches.length === 1 ? `1 match, at ${low}` : `${matches.length} matches, from ${low}`;
}

/** "3 new today", "3 new on Tuesday", "3 new on 4 Nov". */
export function watchFound(hit: { at: string; newCount: number } | undefined, now: Date): string | null {
  if (!hit || !hit.at) return null;
  const when = new Date(hit.at);
  const day = londonDay(when.toISOString());
  const words = (o: Intl.DateTimeFormatOptions) => when.toLocaleDateString('en-GB', { ...o, timeZone: 'Europe/London' });
  const on =
    day === londonDay(now.toISOString())
      ? 'today'
      : day === londonDay(new Date(now.getTime() - 86_400_000).toISOString())
        ? 'yesterday'
        : now.getTime() - when.getTime() < 6 * 86_400_000
          ? `on ${words({ weekday: 'long' })}`
          : `on ${words({ day: 'numeric', month: 'short' })}`;
  return `${hit.newCount} new ${on}`;
}
