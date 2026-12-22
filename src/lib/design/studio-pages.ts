/**
 * The design studio's list of pages: a name for every page in the design
 * report, the ones the preview can show (with a real item for a dynamic
 * page), the ones it cannot and why, and the page a link to the studio asks
 * for (`?page=`, from the cog on every page).
 *
 * Names follow the nav: the section, then the page's own nav label or plain
 * words for the rest of its path, so no two pages share one. Studio-only, so
 * not in $lib/design/studio (that one is in every page's bundle).
 */
import { ROOMS, activeSection, roomFor } from '$lib/nav/site-nav';
import { STUDIO_ROUTE } from './model';
import { routeFor } from './studio-filter';

/** What one item of a dynamic page is called, from its first `[param]` on. */
export const KINDS: Record<string, string> = {
  '/blog/[slug]': 'One post',
  '/blog/tag/[tag]': 'One tag',
  '/blog/preview/[token]': 'One draft preview',
  '/jkai/activity/[id]': 'One event',
  '/jkai/builds/[id]': 'One build',
  '/jkai/develop/[id]': 'One build',
  '/jkai/daydreams/briefing/[day]': 'One day',
  '/jkai/sources/connections/[id]': 'One connection',
  '/news/[source]/[id]': 'One story',
  '/research/[id]': 'One run',
  '/research/[id]/desk': "One run's desk",
  '/trips/[id]': 'One trip',
  '/trips/[id]/places': "One trip's places",
  '/deepdive/share/[token]': 'One shared run',
  '/app/[code]': 'One invitation',
  '/welcome/[code]': 'One invitation',
  '/install/[token]': 'One install link',
  '/follow/[token]': 'One follow link',
  '/admin/access/[person]': 'One person',
  '/admin/ai/datastore/[slug]': 'One collection',
  '/admin/content/blog/[id]': 'One post',
  '/admin/content/quiz-packs/[id]': 'One pack',
};

/**
 * Pages that open with a private link or a pairing code: a real one in the
 * preview would put a live secret in a URL, and some are spent by opening.
 */
export const PRIVATE_LINKS = ['/app/[code]', '/welcome/[code]', '/install/[token]', '/follow/[token]', '/blog/preview/[token]', '/deepdive/share/[token]'];

const WORDS: Record<string, string> = { tos: 'Terms of service', api: 'API', apis: 'APIs', ai: 'AI', jkai: 'jkai', faq: 'FAQ', whatsapp: 'WhatsApp', tvs: 'TVs' };
const word = (seg: string) => WORDS[seg] ?? seg.charAt(0).toUpperCase() + seg.slice(1).replace(/[-_]/g, ' ');
const segs = (path: string) => path.split('/').filter(Boolean);
const under = (prefix: string, route: string) => prefix === '/' ? route === '/' : route === prefix || route.startsWith(`${prefix}/`);

/** Plain words for a route, before making them unique. */
export function baseName(route: string): string {
  if (route === '/') return 'Home page';
  const section = activeSection(route);
  const parts: string[] = [];
  let from: string;
  if (section) {
    parts.push(section.label);
    const item = section.items
      .filter((i) => (i.match ? i.match(route) : under(i.href.split('?')[0], route)) && under(i.href.split('?')[0], route))
      .sort((a, b) => b.href.length - a.href.length)[0];
    if (item && item.label !== section.label) parts.push(item.label);
    from = item?.href.split('?')[0] ?? section.rootHref;
  } else {
    const item = ROOMS.flatMap((r) => r.items)
      .filter((i) => i.href.startsWith('/') && under(i.href.split('?')[0], route))
      .sort((a, b) => b.href.length - a.href.length)[0];
    if (item) parts.push(item.label);
    from = item?.href.split('?')[0] ?? '/';
  }
  const rest = segs(route).slice(segs(from).length);
  const dyn = rest.findIndex((s) => s.startsWith('['));
  const words = (dyn < 0 ? rest : rest.slice(0, dyn)).map(word);
  if (dyn >= 0) words.push(KINDS[route] ?? 'One item');
  // The nav's own name for the page, where it has one.
  const own = ROOMS.flatMap((r) => r.items).find((i) => i.href === route);
  if (own && dyn < 0 && words.length) words[words.length - 1] = own.label;
  for (const w of words) if (parts.at(-1)?.toLowerCase() !== w.toLowerCase()) parts.push(w);
  return parts.join(' · ');
}

/** A name for every route; where two would still be the same, the path says which. */
export function pageNames(routes: readonly string[]): Record<string, string> {
  const base = Object.fromEntries(routes.map((r) => [r, baseName(r)]));
  const count = new Map<string, number>();
  for (const n of Object.values(base)) count.set(n, (count.get(n) ?? 0) + 1);
  return Object.fromEntries(routes.map((r) => [r, count.get(base[r])! > 1 ? `${base[r]} (${r})` : base[r]]));
}

/** The nav room a page sits in, for grouping. */
export function pageGroup(route: string): string {
  if (route.startsWith('/admin')) return 'Admin';
  return roomFor(route)?.label ?? 'Other';
}

/** The design studio's own route. */
export { STUDIO_ROUTE };

/** Admin pages open in the preview only with the studio's frame ticket. */
export const needsFrameTicket = (path: string) => /^\/admin(\/|$)/.test(path);

export interface OwnedPaths {
  id: string;
  paths: string[];
  excludedPaths?: string[];
}

/** The app that serves a path in production (module-ownership.json), if not this site. */
export function servedBy(route: string, modules: readonly OwnedPaths[]): string | null {
  let best: { id: string; len: number } = { id: 'main', len: 0 };
  for (const m of modules) {
    for (const p of m.paths) {
      if (p === '/' || !under(p, route)) continue;
      if (m.excludedPaths?.some((e) => under(e, route))) continue;
      if (p.length > best.len) best = { id: m.id, len: p.length };
    }
  }
  return best.id === 'main' ? null : best.id;
}

/**
 * Pages that hand over to Google by themselves as they load. In the preview,
 * or when every page is measured, that would start a sign-in nobody asked for.
 */
export const SIGNS_IN = ['/welcome/app'];
/** The apps that link this site's design (/api/design/studio.css), by the names the menu gives them. */
export const LINKED_APPS = ['jkai', 'workflows', 'health', 'Drive'] as const;

export type Excluded = 'sign-in' | 'signs-in' | 'studio' | 'app' | 'private' | 'no-item';

/** Why a page cannot be in the preview, in plain words. */
export const WHY: Record<Excluded, string> = {
  'sign-in': 'The sign-in page never opens inside another page, so nothing can trick a click on it.',
  'signs-in': 'It starts a Google sign-in as soon as it opens.',
  studio: 'This is the studio itself.',
  app: `Another app serves it. ${LINKED_APPS.slice(0, -1).join(', ')} and ${LINKED_APPS.at(-1)} take your colours, type and corners from here, but their pages cannot be shown in the preview.`,
  private: 'It opens with a private link or a pairing code.',
  'no-item': 'There is nothing of that kind to show yet.',
};

/** Why a route is left out, or null if the preview can show it. */
export function exclusion(route: string, modules: readonly OwnedPaths[]): Exclude<Excluded, 'no-item'> | null {
  if (/^\/login(\/|$)/.test(route)) return 'sign-in';
  // Admin pages open in the preview with a frame ticket (hooks.server.ts,
  // $lib/server/frame-policy), but never the studio inside its own preview.
  if (route === STUDIO_ROUTE) return 'studio';
  if (SIGNS_IN.includes(route)) return 'signs-in';
  if (servedBy(route, modules)) return 'app';
  if (PRIVATE_LINKS.includes(route)) return 'private';
  return null;
}

export interface PickerEntry {
  route: string;
  /** What the preview loads: the route itself, or a real item of a dynamic one. */
  path: string;
  name: string;
  group: string;
}

export interface Left {
  route: string;
  name: string;
  why: Excluded;
}

/** The pages the preview can show, and the ones it cannot. */
export function buildPicker(
  routes: readonly string[],
  samples: Record<string, string>,
  modules: readonly OwnedPaths[],
): { entries: PickerEntry[]; left: Left[] } {
  const names = pageNames(routes);
  const entries: PickerEntry[] = [];
  const left: Left[] = [];
  for (const route of routes) {
    const why = exclusion(route, modules) ?? (route.includes('[') && !samples[route] ? 'no-item' : null);
    if (why) left.push({ route, name: names[route], why });
    else entries.push({ route, path: route.includes('[') ? samples[route] : route, name: names[route], group: pageGroup(route) });
  }
  const order = [...ROOMS.map((r) => r.label), 'Other', 'Admin'];
  entries.sort((a, b) => order.indexOf(a.group) - order.indexOf(b.group) || a.name.localeCompare(b.name, 'en'));
  return { entries, left };
}

/**
 * The page a link to the studio asks for (`?page=/blog/a-post`): a path on
 * this site, matched to its route. Anything else (another origin, a page the
 * preview cannot show) comes back with the reason.
 */
export function requestedPage(
  raw: string | null,
  routes: readonly string[],
  modules: readonly OwnedPaths[],
  names: Record<string, string>,
): { route: string; path: string } | { error: string } | null {
  if (raw === null || raw === '') return null;
  if (!raw.startsWith('/') || raw.startsWith('//') || raw.includes('\\') || raw.length > 512) return { error: 'That link did not name a page on this site, so the studio is showing the home page.' };
  let path: string;
  try {
    const u = new URL(raw, 'http://studio.invalid');
    if (u.origin !== 'http://studio.invalid') return { error: 'That link did not name a page on this site, so the studio is showing the home page.' };
    path = u.pathname;
  } catch {
    return { error: 'That link did not name a page on this site, so the studio is showing the home page.' };
  }
  const route = routeFor(path, routes);
  if (!route) return { error: `${path} is not a page the studio knows, so it is showing the home page.` };
  const why = exclusion(route, modules);
  if (why) return { error: `${names[route] ?? path} cannot be shown in the preview. ${WHY[why]} Showing the home page instead.` };
  return { route, path: path.length > 1 ? path.replace(/\/+$/, '') : path };
}
