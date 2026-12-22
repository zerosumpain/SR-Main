/** Which page of the design report an address in the studio's preview is. Studio only. */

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
