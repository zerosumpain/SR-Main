/**
 * The colour each part of the site opens in: the ground its cover or title
 * band stands on (the seven are in $lib/styles/sr-grounds.css).
 *
 * The front page ends on four doors, and the page behind a door opens in that
 * door's colour (components/now/WayOn.svelte). The rest go by the menu's rooms,
 * so a colour says roughly where you are: olive is home life, pale is what came
 * in and what is known, petrol is the site and its machinery.
 *
 * One list, read by the openers themselves ($lib/design/page-ground), so no
 * page has to say its own. A page that wants another passes `ground` to its
 * opener. The design studio can give any section or page another colour
 * (Posters), and that wins over this list from the same address down.
 * Client-safe and in every page's bundle: keep it a list.
 */
import type { Ground } from '$lib/now/palette';
import { scopeCovers, scopeSpecificity, type Scope } from './model';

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
  '/jkai/daydreams': 'orange',
  '/jkai/daydreams/working': 'petrol',
  '/jkai/daydreams/schedule': 'olive',
  '/jkai/daydreams/mail': 'pale',
  '/jkai/daydreams/watches': 'olive',
  '/jkai/daydreams/briefing': 'sky',
  '/jkai/daydreams/impact': 'cream',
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

/** The part of a design this needs: the whole site's colour, and each part's. */
export interface GroundChoices {
  ground?: Ground;
  scopes: Pick<Scope, 'route' | 'exact' | 'ground'>[];
}
export interface GroundSource {
  ground: Ground | null;
  /** The address it is set for; null when nothing is, or for the whole site. */
  at: string | null;
  /** Set in the design studio, on this very page. */
  own: boolean;
}

/** The colour an address opens in and where that is said: the studio's choice, else the list above. The nearer address wins; between equals, the studio. */
export function groundSource(path: string, design?: GroundChoices | null, routeId = path): GroundSource {
  const clean = path.replace(/\/+$/, '') || '/';
  let at = clean === '/' ? '' : clean;
  while (at && !Object.hasOwn(SECTION_GROUND, at)) at = at.slice(0, at.lastIndexOf('/'));
  const chosen = design?.scopes
    .filter((s) => s.ground && scopeCovers(s, routeId, clean))
    .sort((a, b) => scopeSpecificity(b) - scopeSpecificity(a))[0];
  if (chosen && (chosen.exact || chosen.route.length >= at.length)) return { ground: chosen.ground!, at: chosen.route, own: chosen.exact };
  if (at) return { ground: SECTION_GROUND[at], at, own: false };
  return { ground: design?.ground ?? null, at: null, own: false };
}

/** The colour for an address, or null for a page that opens on plain ink. */
export const groundFor = (path: string, design?: GroundChoices | null, routeId?: string): Ground | null => groundSource(path, design, routeId).ground;

/**
 * What a page's opener stands on. `asked` is the page's own colour, when it
 * passes one: only a colour the studio gives this very page wins over that.
 * Ink is the plain dark band, which wears no ground at all.
 */
export function openerGround(asked: Ground | null | undefined, path: string, design?: GroundChoices | null, routeId?: string): Ground | null {
  const s = groundSource(path, design, routeId);
  const on = asked === undefined || s.own ? s.ground : asked;
  return on === 'ink' && (asked === undefined || s.own) ? null : on;
}
