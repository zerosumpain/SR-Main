/**
 * What the design studio's settings may show anyone but the owner.
 *
 * The settings name pages: a layer of its own on one draft post carries that
 * post's address, and page layouts and sections list parts of the site a
 * visitor is not offered. The root layout's data is readable by whoever loads
 * a page, so it gets only what draws the pages they can open.
 */
import { isPublicPath } from '$lib/auth';
import { getPostBySlug, getPostsByTag } from '$lib/blog';
import { ROOMS, SECTIONS } from '$lib/nav/site-nav';
import { isRoute, routeCovers, scopeCovers, type Scope, type StudioSettings } from './model';
import { designReport } from './report';
import { studioSheet } from './css';
import { routeFor } from './studio-filter';

const ROUTES = designReport.pages.map((p) => p.route);
/** Sections the menu names. It is in every page's bundle, so their addresses tell nobody anything, and it has the split-out apps' own (/health, /drive), which the report does not. */
const MENU = new Set([...SECTIONS.map((x) => x.rootHref), ...ROOMS.flatMap((r) => r.items.map((i) => i.href))]);

/**
 * One post, project or shared link, rather than a page of the site: its
 * address is the owner's to give. That is anything not known to be a page or a
 * section of them, so an address nobody recognises is kept back, not sent.
 */
function isItem(sc: Pick<Scope, 'route' | 'exact'>, routes: readonly string[]): boolean {
  if (routes.includes(sc.route) || MENU.has(sc.route)) return false;
  return sc.exact || !routes.some((r) => routeCovers(sc.route, r));
}

/** The page being asked for. Read only when a layer is for one item, so other visits keep the root layout's data as they move about. */
export interface PageAsked {
  path: () => string;
  /** Whether it opens, rather than answering 404 (`pageOpens`). */
  opens: () => Promise<boolean>;
}

/**
 * The settings for a visitor (`reach` empty) or a member (`reach`: the pages
 * their permissions open). A layer for one item is sent on that item's own
 * page alone, and not if that page is a 404: the layer would say a guessed
 * draft is there.
 */
export async function publicStudio(s: StudioSettings, reach: readonly string[], page: PageAsked, routes: readonly string[] = ROUTES): Promise<StudioSettings> {
  const open = (route: string) => isPublicPath(route) || reach.some((r) => route === r || route.startsWith(`${r}/`));
  const reachable = routes.filter(open);
  const own = s.scopes.filter((sc) => isItem(sc, routes) && scopeCovers(sc, page.path()));
  const showOwn = own.length > 0 && (await page.opens().catch(() => false));
  const scopes = s.scopes.filter((sc) => (isItem(sc, routes) ? showOwn && own.includes(sc) : open(sc.route) || reachable.some((r) => scopeCovers(sc, r))));
  const { updatedAt: _saved, scheme: _name, ...rest } = s;
  return {
    ...rest,
    scopes: scopes.map(({ scheme: _own, ...sc }) => sc),
    pageLayouts: Object.fromEntries(Object.entries(s.pageLayouts).filter(([route]) => reachable.includes(route))),
  };
}

/**
 * Does this page open for a visitor? The root layout's data goes out with a
 * 404 too, and is made before the page has answered, so it asks for itself.
 * Only for the pages whose items are public; any other kind counts as shut and
 * wears its section's design.
 */
export async function pageOpens(routeId: string | null, params: Partial<Record<string, string>>): Promise<boolean> {
  if (!routeId) return false;
  if (!routeId.includes('[')) return true;
  if (routeId === '/blog/[slug]') return !!(await getPostBySlug(params.slug ?? ''));
  if (routeId === '/blog/tag/[tag]') return (await getPostsByTag(params.tag ?? '')).length > 0;
  return false;
}

/**
 * One page's design as CSS, for the apps that link it. Anyone may ask about
 * any address, so a layer for one item of THIS site is left out: a changed
 * answer would say the item exists.
 */
export function publicSheet(s: StudioSettings, path: string | null, routes: readonly string[] = ROUTES): string {
  if (!path || path.length > 200 || !isRoute(path)) return studioSheet({ ...s, scopes: [] }, '');
  const scopes = s.scopes.filter((sc) => !isItem(sc, routes));
  return studioSheet({ ...s, scopes }, routeFor(path, routes) ?? path, path);
}
