/**
 * Every address the owner's ranking may name: the nav manifest's places, the
 * admin pages and the project cards. Never the route tree (see the rules in site-nav.ts).
 */
import { adminPages } from '$lib/nav/admin-nav';
import { placesFor } from '$lib/nav/go';
import { PROJECT_CARDS } from '$lib/projects/cards';
import type { ProjectCard } from '$lib/projects/views';

export interface UsedPlace {
  label: string;
  href: string;
  /** The room, or "Project". */
  context: string;
  /** Another app answers there: a full page load, not a client route. */
  external: boolean;
  /** One plain sentence, where the menu has one. */
  blurb?: string;
}

/** An address as the tally keys it: project cards end in a slash or not, by habit. */
export const placeKey = (href: string): string => href.replace(/(.)\/$/, '$1');

/** "Casebook — the evidence under the slides" is Casebook on a chip. */
export const shortName = (title: string): string => title.split(/\s+[—–]\s+/)[0];

export function ownerPlaces(ownerCards: readonly ProjectCard[]): Map<string, UsedPlace> {
  const out = new Map<string, UsedPlace>();
  for (const p of placesFor(true)) {
    // Home and the project index are where you go to find a place, not one.
    if (p.href === '/' || p.href === '/projects') continue;
    out.set(placeKey(p.href), { label: p.label, href: p.href, context: p.context, external: p.item.external === true });
  }
  for (const page of adminPages()) {
    const key = placeKey(page.href);
    if (!out.has(key)) out.set(key, { label: page.label, href: page.href, context: page.inAdmin ? `Admin · ${page.section}` : page.section, external: false, blurb: page.blurb });
    // A visit is tallied by path, so these are never ranked: they are only found by name.
    for (const tab of page.tabs ?? []) out.set(tab.href, { label: tab.label, href: tab.href, context: `Admin · ${page.label}`, external: false });
  }
  for (const c of [...PROJECT_CARDS, ...ownerCards]) {
    if (!c.href.startsWith('/')) continue;
    const key = placeKey(c.href);
    if (!out.has(key)) out.set(key, { label: shortName(c.title), href: c.href, context: 'Project', external: c.separateApp === true || c.href.startsWith('/wildmind') });
  }
  return out;
}
