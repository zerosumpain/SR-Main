/**
 * The colour each part of the site opens in: the ground its cover or title
 * band stands on (the seven are in $lib/styles/sr-grounds.css).
 *
 * The front page ends on four doors, and the page behind a door opens in that
 * door's colour (components/now/WayOn.svelte). The rest go by the menu's rooms,
 * so a colour says roughly where you are: olive is home life, pale is what came
 * in and what is known, petrol is the site and its machinery.
 *
 * One list, read by the openers themselves, so no page has to say its own. A
 * page that wants another passes `ground` to its opener. Client-safe and in
 * every page's bundle: keep it a list.
 */
import type { Ground } from '$lib/now/palette';

/** By address, and everything under it. The longest that fits wins. */
export const SECTION_GROUND: Readonly<Record<string, Ground>> = {
  // Show
  '/projects': 'petrol',
  '/blog': 'orange',
  '/rambler': 'orange',
  '/releases': 'olive',
  // Life
  '/health': 'sky',
  '/home': 'olive',
  '/home/wishlist': 'orange',
  '/trips': 'olive',
  '/follow': 'olive',
  '/capture': 'olive',
  '/whatsapp': 'olive',
  // Know
  '/news': 'pale',
  '/research': 'pale',
  '/deepdive': 'pale',
  // Run
  '/admin': 'petrol',
  '/admin/content': 'orange',
  // Small print, and the way in
  '/privacy': 'cream',
  '/tos': 'cream',
  '/login': 'petrol',
  '/auth-error': 'orange',
  '/welcome': 'petrol',
};

/** The colour for an address, or null for a page that opens on plain ink. */
export function groundFor(path: string): Ground | null {
  let at = path.replace(/\/+$/, '');
  while (at) {
    if (Object.hasOwn(SECTION_GROUND, at)) return SECTION_GROUND[at];
    at = at.slice(0, at.lastIndexOf('/'));
  }
  return null;
}
