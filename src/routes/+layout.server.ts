import type { LayoutServerLoad } from './$types';
import { isOwnerRequest } from '$lib/server/owner';
import { reachablePages } from '$lib/access/catalogue';
import { env } from '$env/dynamic/private';
import { viewerOf } from '$lib/server/viewer';
import { analyticsIdentity } from '$lib/analytics/identity.server';
import { SITE_THEME_COOKIE, themeFromCookie } from '$lib/theme/site-theme.svelte';
import { pageOpens, publicStudio } from '$lib/design/public.server';
import { TRY_COOKIE } from '$lib/design/model';
import { findVersion, loadStudio } from '$lib/design/studio.server';

/**
 * One thing, sitewide: is this the owner?
 *
 * The nav manifest marks owner-only destinations (`$lib/nav/site-nav`), and
 * without this every page would go on offering `/news`, `/drive`,
 * `/jkai` and `/research` to signed-out readers — five cells that each 302
 * straight back to `/login`. That was live on `/`, `/blog/*`, `/projects`,
 * `/decks` and `/releases` before this load existed.
 *
 * It is a session read (`locals.auth()`) plus, in dev only, a private-address
 * check — no database work. Pages that already compute their own `isOwner` keep
 * doing so; this is for the chrome, which has no load of its own.
 */
export const load: LayoutServerLoad = async (event) => {
  const { locals, getClientAddress, cookies } = event;
  const isOwner = await isOwnerRequest({ locals, getClientAddress }).catch(() => false);
  // While the owner views the site as someone else, the chrome says so on every
  // page ($lib/server/view-as). Only ever set for the owner's own session.
  const viewingAs = locals.viewingAs ? { email: locals.viewingAs.email, kind: locals.viewingAs.kind } : null;
  // Any session at all, owner or member. The home page's top-left cell reads
  // it: a signed-out visitor is shown none of the gated sections, so without a
  // "Sign in" there they have no route in.
  // A saved design the owner is trying on the real site. The cookie names it;
  // only the owner's session makes it count, so it can show nobody else a thing.
  const tried = isOwner ? await findVersion(cookies.get(TRY_COOKIE)) : null;
  const studio = tried?.settings ?? (await loadStudio());
  const navReach = isOwner ? [] : await memberReach(event);
  const signedIn = isOwner || !!(await locals.auth().catch(() => null))?.user;
  return {
    isOwner,
    signedIn,
    navReach,
    viewingAs,
    analytics: signedIn ? await analyticsLabel(event, isOwner) : null,
    // Night unless paper was chosen; only pages that have moved onto the
    // design system act on it ($lib/theme/site-theme).
    // A visitor with no cookie sees the studio's first-visit ground.
    siteTheme: cookies.get(SITE_THEME_COOKIE) ? themeFromCookie(cookies.get(SITE_THEME_COOKIE)) : (studio.mode ?? 'night'),
    // The owner's design studio overrides (tokens, colours, type, page
    // layouts; sitewide and per section or page), applied by the root
    // layout's <style> and by <Layout>. Cached per process; empty on any failure.
    // Anyone else gets only the parts that draw pages they can open.
    designStudio: isOwner ? studio : await publicStudio(studio, navReach, { path: () => event.url.pathname, opens: () => pageOpens(event.route.id, event.params) }),
    ...(tried ? { designTrial: { id: tried.id, name: tried.name } } : {}),
  };
};

/**
 * The role label Umami carries for a signed-in session (never an email), so
 * the owner's and family's use can be told apart from readers'. A lookup that
 * fails labels nothing, which leaves the visit counted as an anonymous one.
 */
async function analyticsLabel(event: Parameters<LayoutServerLoad>[0], isOwner: boolean) {
  if (isOwner) return analyticsIdentity({ kind: 'owner' }, env.AUTH_SECRET);
  try {
    return analyticsIdentity(await viewerOf(event), env.AUTH_SECRET);
  } catch {
    return null;
  }
}

/**
 * The pages a member's permissions open, so the nav offers them (and only
 * them). One lookup, for a signed-in non-owner only — the owner and signed-out
 * visitors cost nothing more than before. A lookup that fails offers nothing.
 */
async function memberReach(event: Parameters<LayoutServerLoad>[0]): Promise<string[]> {
  try {
    const viewer = await viewerOf(event);
    return viewer.kind === 'member' ? reachablePages(viewer.grants) : [];
  } catch {
    return [];
  }
}
