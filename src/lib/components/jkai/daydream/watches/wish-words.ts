// The words and the ordering on a thing to buy. PURE.

import { SEARCHES_PER_DAY, searchesToday } from '$lib/wishlist/due';
import { formatPence } from '$lib/wishlist/match';
import { SCAN_CATEGORIES } from '$lib/wishlist/sources/scan';
import { searchQueries } from '$lib/wishlist/sources/search';
import type { FeedRef, Verdict, WishItem, WishOffer } from '$lib/wishlist/types';
import type { CompareRow } from '$lib/wishlist/value';

/** `factor` sorts by the item's heaviest value factor — the GPU, the screen, the nights. */
export type SortKey = 'value' | 'price' | 'factor';

export const sortsFor = (factors: { label: string }[]): [SortKey, string][] => [
  ['value', 'Best value'],
  ['price', 'Cheapest'],
  ...(factors.length ? ([['factor', `Best ${factors[0].label.toLowerCase()}`]] as [SortKey, string][]) : []),
];

// Unscored rows sort last whatever the key — an unknown is not a zero.
const last = (n: number | null, dir: 1 | -1) => (n === null ? Infinity : dir * n);

export function sortRows(rows: CompareRow[], key: SortKey, heaviest: number): CompareRow[] {
  const by: Record<SortKey, (r: CompareRow) => number> = {
    value: (r) => last(r.value, -1),
    price: (r) => r.comparePence,
    factor: (r) => last(r.factors[heaviest]?.score ?? null, -1),
  };
  return [...rows].sort((a, b) => by[key](a) - by[key](b) || a.comparePence - b.comparePence);
}

/** The factor columns as one line, for a phone, where the columns are hidden. */
export const specLine = (r: CompareRow) =>
  r.factors
    .filter((f) => f.shown)
    .map((f) => `${f.shown}${f.sub && !f.sub.startsWith('score') ? ' ' + f.sub : ''}`)
    .join(' · ') || 'nothing stated';

export const heaviestOf = (factors: { weight: number }[]) => factors.reduce((h, f, n) => (f.weight > (factors[h]?.weight ?? -1) ? n : h), 0);

const pct = (w: number) => `${Math.round(w * 100)}%`;

export function explainValue(factors: { label: string; weight: number }[]): string {
  if (!factors.length) return 'Nothing measurable was asked for, so value is price alone: the cheapest here = 100.';
  return `Value is performance per pound, best here = 100. Performance weighs ${factors.map((f) => `${f.label} ${pct(f.weight)}`).join(', ')}, each against a typical good one; a factor a listing does not state counts as half that, so hiding a spec never helps.`;
}

export const WHEN = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Europe/London',
  weekday: 'short',
  day: 'numeric',
  month: 'short',
  hour: '2-digit',
  minute: '2-digit',
  hour12: false,
});
const DAY = new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/London', day: 'numeric', month: 'short', year: 'numeric' });

export const VERDICT: Record<Verdict, { label: string; tone: string }> = {
  match: { label: 'Match', tone: 't-good' },
  possible: { label: 'Check', tone: 't-watch' },
  near: { label: 'Near miss', tone: 't-action' },
  over: { label: 'Over budget', tone: 't-steady' },
  no: { label: 'No', tone: 't-quiet' },
};

export function feedLabel(f: FeedRef): string {
  if (f.source === 'hukd-tag') return `hotukdeals · ${f.value}`;
  if (f.source === 'pricerunner-cl') return `PriceRunner · ${f.value.split('/')[1]?.replace(/-/g, ' ') ?? f.value}`;
  if (f.source === 'ocuk-cat') return `Overclockers · ${f.value.split('/').at(-1)?.replace(/-/g, ' ') ?? f.value}`;
  if (f.source === 'scan-cat') return `Scan · ${SCAN_CATEGORIES[f.value] ?? f.value}`;
  if (f.source === 'reddit') return `r/${f.value}`;
  if (f.source === 'holidaypirates') return 'HolidayPirates';
  return `web · “${f.value}”`;
}

export function host(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, '');
  } catch {
    return url;
  }
}

/** "was £999.99 · low £949.99" — a chart in a table cell this narrow is all axis labels. */
export function history(o: WishOffer): string {
  if (o.history.length < 2) return 'one price so far';
  const first = o.history[0].pence;
  const low = Math.min(...o.history.map((h) => h.pence));
  const parts = [`was ${formatPence(first)}`];
  if (low < o.pricePence) parts.push(`low ${formatPence(low)}`);
  else if (low === o.pricePence && o.pricePence < first) parts.push('lowest yet');
  return parts.join(' · ');
}

export const reasons = (o: WishOffer) => o.results.map((r) => (r.ok === false ? '✕ ' : r.ok === null ? '? ' : '') + r.reason).join(' · ');

export function itemMeta(i: WishItem, now = new Date()): string[] {
  const parts: string[] = [i.kind === 'hunt' ? 'Looking for listings' : 'Price watch'];
  if (i.forPerson) parts.push(`for ${i.forPerson}`);
  if (i.deadline) parts.push(`by ${DAY.format(new Date(i.deadline))}`);
  parts.push(i.lastCheckedAt ? `checked ${WHEN.format(new Date(i.lastCheckedAt))}` : 'first check running…');
  if (i.kind === 'hunt' && searchQueries(i.feeds).length) parts.push(`${searchesToday(i, now)} of ${SEARCHES_PER_DAY} web searches today`);
  return parts;
}
