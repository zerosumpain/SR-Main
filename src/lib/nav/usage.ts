/**
 * Which places get used, as one decaying score per address.
 *
 * A visit adds 1; a score halves every fortnight. So a place opened daily for
 * a month beats one opened thirty times last summer, and nothing has to be
 * pruned by hand. PURE: the store is `$lib/server/nav-usage`.
 */
export interface Tally {
  [href: string]: { s: number; t: number };
}

export const HALF_LIFE_MS = 14 * 86_400_000;
/** Addresses kept. The lowest-scored fall off. */
export const TALLY_KEPT = 60;
/** Reopening the same place within this is one visit: a reload is not a preference. */
export const SAME_VISIT_MS = 10 * 60_000;

export function scoreAt(entry: { s: number; t: number } | undefined, now: number): number {
  if (!entry) return 0;
  return entry.s * 0.5 ** (Math.max(0, now - entry.t) / HALF_LIFE_MS);
}

export function withVisit(tally: Tally, href: string, now: number): Tally {
  const before = tally[href];
  if (before && now - before.t < SAME_VISIT_MS) return tally;
  const next: Tally = { ...tally, [href]: { s: scoreAt(before, now) + 1, t: now } };
  const kept = Object.entries(next)
    .sort((a, b) => scoreAt(b[1], now) - scoreAt(a[1], now))
    .slice(0, TALLY_KEPT);
  return Object.fromEntries(kept);
}

/** Addresses by score, best first. Ties keep the order they were first given in. */
export function ranked(tally: Tally, now: number): string[] {
  return Object.keys(tally).sort((a, b) => scoreAt(tally[b], now) - scoreAt(tally[a], now));
}

/** A stored value as a tally: anything malformed is dropped, never thrown on. */
export function asTally(raw: unknown): Tally {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  const out: Tally = {};
  for (const [href, v] of Object.entries(raw)) {
    const e = v as { s?: unknown; t?: unknown } | null;
    if (!href.startsWith('/') || !e || typeof e.s !== 'number' || typeof e.t !== 'number') continue;
    if (Number.isFinite(e.s) && Number.isFinite(e.t) && e.s > 0) out[href] = { s: e.s, t: e.t };
  }
  return out;
}

/**
 * The project an address belongs to: `/projects/spend/payee/x` is Spend. The
 * longest known address that contains it wins.
 */
export function owningHref(path: string, known: readonly string[]): string | null {
  const clean = path.split(/[?#]/)[0].replace(/(.)\/$/, '$1');
  let best: string | null = null;
  for (const href of known) {
    if (clean !== href && !clean.startsWith(href === '/' ? '\0' : `${href}/`)) continue;
    if (!best || href.length > best.length) best = href;
  }
  return best;
}
