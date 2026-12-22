/**
 * Which cut goes between two posters. The cuts that are drawn for a page are
 * handed to Posters.svelte by that page (the front page's are in ./index), so
 * that no other page has to download them.
 */
import type { Cut } from './cut';
import { dash, iris, melt } from './plain';

/** By the id of the poster that is left, or 'me>how' for one pair only. */
export type Cuts = Readonly<Record<string, Cut>>;
/** For a poster that is not in the list. */
export const PLAIN: Cut = iris([0.5, 0.5]);

/** What a poster is, as far as choosing a cut goes. */
export interface End {
  id: string;
  /** Its colour, or colours. */
  ground: string;
  /** Its source isn't answering, so there is nothing on it to cut with. */
  quiet?: boolean;
}
/** `cuts` is the page's own list. A page without one gets the plain cuts. */
export function cutFor(here: End, next: End, cuts: Cuts = {}): Cut {
  const same = here.ground === next.ground;
  if (here.quiet) return same ? melt : dash;
  return cuts[`${here.id}>${next.id}`] ?? cuts[here.id] ?? (same ? melt : PLAIN);
}
