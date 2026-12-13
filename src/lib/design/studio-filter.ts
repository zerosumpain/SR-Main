/**
 * "Only what changes this page" in the design studio: which settings change
 * the page in the preview. Two sources, in order of trust:
 *
 * - the preview itself: each spacing token pushed to its slider's ends, and
 *   what moved (`movedTokens`). This is what is on screen, at the width on
 *   screen, including grids the report cannot see (hand-written or literal);
 * - the design report (`reportReaches`), from the source: used until the
 *   preview has been checked, or if it cannot be.
 *
 * Studio-only, so not in $lib/design/studio (that one is in every page's
 * bundle through the root layout).
 */
import { kindReads, routeCovers } from './studio';

export interface FilterPage {
  route: string;
  onLayout: boolean;
  grids: Record<string, number>;
}

/** Does the report say this token reaches this page, worn with a layout that reads `layoutReads`? */
export function reportReaches(
  c: { name: string; kinds: readonly string[] },
  page: FilterPage,
  layoutReads: readonly string[] | undefined,
): boolean {
  if (page.onLayout && layoutReads?.includes(c.name)) return true;
  return Object.keys(page.grids).some((k) => kindReads(c.kinds, k));
}

/**
 * The tokens to show for a page: what moved in the preview once it has been
 * checked, else what the report says; plus any the owner pointed at.
 */
export function shownTokens(
  controls: readonly { name: string; kinds: readonly string[] }[],
  page: FilterPage,
  layoutReads: readonly string[] | undefined,
  moved: ReadonlySet<string> | null,
  revealed: readonly string[] = [],
): Set<string> {
  const out = new Set<string>(revealed);
  for (const c of controls) {
    if (moved ? moved.has(c.name) : reportReaches(c, page, layoutReads)) out.add(c.name);
  }
  return out;
}

/**
 * Which tokens moved something: per token, a fingerprint of the page at rest
 * taken just before, and one at each value tried. Any difference counts. The
 * rest is taken per token because a page still loading moves by itself.
 */
export function movedTokens(probes: Record<string, { base: readonly string[]; runs: readonly (readonly string[])[] }>): Set<string> {
  const out = new Set<string>();
  for (const [token, { base, runs }] of Object.entries(probes)) {
    if (runs.some((r) => r.length !== base.length || r.some((x, i) => x !== base[i]))) out.add(token);
  }
  return out;
}

/** The slider values a live check tries: both ends, so a value clamped at one end still shows. */
export function probeValues(c: { min: number; max: number }): number[] {
  return [c.min, c.max];
}

/**
 * The report route a path in the preview is on: itself, else the dynamic
 * route that matches it with the most fixed segments (`/blog/a-post` is
 * `/blog/[slug]`). Route groups `(x)` take no segment.
 */
export function routeFor(pathname: string, routes: readonly string[]): string | null {
  const path = pathname.length > 1 ? pathname.replace(/\/+$/, '') : pathname;
  if (routes.includes(path)) return path;
  const want = path.split('/').filter(Boolean);
  let best: string | null = null;
  let bestScore = -1;
  for (const r of routes) {
    if (!r.includes('[')) continue;
    const segs = r.split('/').filter((s) => s && !/^\(.*\)$/.test(s));
    const score = matchSegments(segs, want);
    if (score > bestScore) {
      best = r;
      bestScore = score;
    }
  }
  return best;
}

/** Fixed segments matched, or -1 if the route does not match. */
function matchSegments(segs: string[], want: string[]): number {
  let i = 0;
  let fixed = 0;
  for (let s = 0; s < segs.length; s++) {
    const seg = segs[s];
    if (/^\[\[?\.\.\..+\]\]?$/.test(seg)) {
      // [...rest] takes one or more; [[...rest]] none or more. It must be last to match here.
      if (s !== segs.length - 1) return -1;
      return seg.startsWith('[[') || i < want.length ? fixed : -1;
    }
    if (/^\[\[.+\]\]$/.test(seg)) {
      // [[optional]]: take one if what follows still matches.
      const rest = segs.slice(s + 1);
      const take = i < want.length ? matchSegments(rest, want.slice(i + 1)) : -1;
      const skip = matchSegments(rest, want.slice(i));
      if (take < 0 && skip < 0) return -1;
      return fixed + Math.max(take, skip);
    }
    if (i >= want.length) return -1;
    if (/^\[.+\]$/.test(seg)) {
      i++;
      continue;
    }
    if (seg !== want[i]) return -1;
    i++;
    fixed++;
  }
  return i === want.length ? fixed : -1;
}

/** The page accents in force on a route: their indices in the list, most specific first. */
export function accentsCovering(pageAccents: readonly { route: string }[], route: string): number[] {
  return pageAccents
    .map((p, i) => ({ i, route: p.route }))
    .filter((p) => routeCovers(p.route, route))
    .sort((a, b) => b.route.length - a.route.length)
    .map((p) => p.i);
}

/** The parts of the site a route is in that could have a colour of their own, most specific first. */
export function areasCovering<A extends { route: string }>(areas: readonly A[], route: string, taken: readonly { route: string }[]): A[] {
  return areas
    .filter((a) => routeCovers(a.route, route) && !taken.some((t) => t.route === a.route))
    .sort((a, b) => b.route.length - a.route.length);
}
