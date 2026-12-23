// src/lib/site-review/signals.ts
//
// What each surface has been like for the last thirty days. PURE.
//
// No model reads or writes any of this: it is counting, so it can be shown as
// it stands and replayed for a past date. A signal nobody records is `null` and
// says so. It is never nought, because "nobody opened it" and "nobody was
// counting" lead to opposite decisions.

export const WINDOW_DAYS = 30;

export interface PathCount {
  path: string;
  views: number;
}

/** What the loaders hand over, already placed on surfaces. */
export interface RawSignals {
  /** Thirty days and the thirty before. Null when the analytics did not answer. */
  views: { mine: PathCount[]; all: PathCount[]; mineBefore: PathCount[]; allBefore: PathCount[] } | null;
  releases: Array<{ repo: string; at: string; title: string; surfaceId: string | null }>;
  /** Repositories that have ever sent a release to the log. */
  reporting: string[];
  asks: Array<{ at: string; text: string; surfaceId: string | null }>;
  trouble: Array<{ what: string; count: number; last: string; surfaceId: string }>;
}

export interface SurfaceState {
  id: string;
  use: { mine: number; others: number; mineBefore: number; othersBefore: number } | null;
  changes: { count: number; last: string | null; titles: string[] } | null;
  asks: Array<{ at: string; text: string }>;
  trouble: Array<{ what: string; count: number; last: string }>;
}

export interface SurfaceLike {
  id: string;
  title: string;
  kind: string;
  repo: string;
  paths: string[];
}

const sum = (rows: readonly PathCount[], mine: (path: string) => boolean): number => rows.reduce((n, r) => (mine(r.path) ? n + r.views : n), 0);

export function assemble(list: readonly SurfaceLike[], raw: RawSignals, ownerOf: (path: string) => string | null): Map<string, SurfaceState> {
  const reporting = new Set(raw.reporting.map((r) => r.toLowerCase()));
  const surfacesIn = new Map<string, number>();
  for (const s of list) if (s.kind !== 'integration') surfacesIn.set(s.repo, (surfacesIn.get(s.repo) ?? 0) + 1);
  const owner = new Map<string, string | null>();
  const placed = (path: string): string | null => {
    if (!owner.has(path)) owner.set(path, ownerOf(path));
    return owner.get(path)!;
  };
  // An app that has sent no visit from anyone in sixty days is not counting
  // them: Health, Drive, Workflows and jkai each stopped the day they left Main,
  // and reading that as "nobody opened it" would call the busiest apps dead.
  const counting = new Set<string>();
  const repoById = new Map(list.map((s) => [s.id, s.repo]));
  for (const r of [...(raw.views?.all ?? []), ...(raw.views?.allBefore ?? [])]) {
    const id = r.views > 0 ? placed(r.path) : null;
    if (id) counting.add(repoById.get(id)!);
  }
  const out = new Map<string, SurfaceState>();
  for (const s of list) {
    const here = (path: string): boolean => placed(path) === s.id;
    const v = raw.views;
    let use: SurfaceState['use'] = null;
    if (v && s.paths.length && counting.has(s.repo)) {
      const mine = sum(v.mine, here);
      const mineBefore = sum(v.mineBefore, here);
      use = { mine, others: Math.max(0, sum(v.all, here) - mine), mineBefore, othersBefore: Math.max(0, sum(v.allBefore, here) - mineBefore) };
    }
    // A repository with one surface is that surface; with several, a release
    // belongs to a surface only when its own words or files place it.
    const alone = surfacesIn.get(s.repo) === 1;
    const rel = raw.releases.filter((r) => (alone ? r.repo.toLowerCase() === s.repo.toLowerCase() : r.surfaceId === s.id)).sort((a, b) => b.at.localeCompare(a.at));
    out.set(s.id, {
      id: s.id,
      use,
      changes: s.kind === 'integration' || !reporting.has(s.repo.toLowerCase()) ? null : { count: rel.length, last: rel[0]?.at ?? null, titles: [...new Set(rel.map((r) => r.title))].slice(0, 12) },
      asks: raw.asks.filter((a) => a.surfaceId === s.id).map(({ at, text }) => ({ at, text })).sort((a, b) => b.at.localeCompare(a.at)),
      trouble: raw.trouble.filter((t) => t.surfaceId === s.id).map(({ what, count, last }) => ({ what, count, last })).sort((a, b) => b.count - a.count),
    });
  }
  return out;
}

/** What is not measured about a surface, in words. An unmeasured surface is itself a finding. */
export function notMeasured(s: SurfaceLike, st: SurfaceState): string[] {
  const out: string[] = [];
  if (!st.use) out.push(s.kind === 'phone' ? 'how often you open it' : s.kind === 'integration' ? 'what relies on it' : 'visits');
  if (!st.changes && s.kind !== 'integration') out.push('releases');
  return out;
}

/** Plain facts worth a line on the page, worst first. No judgement a number does not make. */
export function flags(s: SurfaceLike, st: SurfaceState): string[] {
  const out: string[] = [];
  for (const t of st.trouble.slice(0, 2)) out.push(t.what);
  if (st.asks.length >= 3) out.push(`You asked for changes ${st.asks.length} times`);
  if (st.use && st.changes && st.changes.count >= 3 && st.use.mine === 0) out.push(`${st.changes.count} releases, and you didn’t open it`);
  if (st.use && st.use.mine + st.use.others === 0 && s.kind !== 'integration') out.push('Nobody opened it');
  return out;
}

// ── Whose turn it is ───────────────────────────────────────────────────────

export interface Unit {
  /** A surface id, or a group's. */
  id: string;
  title: string;
  surfaceIds: string[];
  /** Days between reviews. */
  every: number;
  /** How much is going on there; decides who goes first among equals. */
  busy: number;
}

const activity = (st: SurfaceState): number => (st.use?.mine ?? 0) + st.asks.length * 15 + st.trouble.length * 10 + Math.min(20, st.changes?.count ?? 0);

/**
 * What one review takes on. A surface with something going on is a review by
 * itself, every fortnight when it is busy and every month when it is not. The
 * rest are looked at together once a month, by kind, because "does this still
 * earn its place?" is a question about a set. At today's register that is one
 * review a day.
 */
export function units(list: readonly SurfaceLike[], states: ReadonlyMap<string, SurfaceState>): Unit[] {
  const out: Unit[] = [];
  const quiet = new Map<string, { title: string; ids: string[] }>();
  const put = (key: string, title: string, id: string): void => {
    const q = quiet.get(key) ?? { title, ids: [] };
    q.ids.push(id);
    quiet.set(key, q);
  };
  for (const s of list) {
    const a = activity(states.get(s.id)!);
    if (s.kind === 'integration') put('integrations', 'The services it connects to', s.id);
    else if (s.kind === 'phone') put('phone', 'The iPhone app', s.id);
    else if (a >= 100) out.push({ id: s.id, title: s.title, surfaceIds: [s.id], every: 14, busy: a });
    else if (a >= 12) out.push({ id: s.id, title: s.title, surfaceIds: [s.id], every: 30, busy: a });
    else if (s.kind === 'project') put('quiet-projects', 'Quiet projects', s.id);
    else put('quiet-pages', 'Quiet pages', s.id);
  }
  for (const [key, q] of quiet) out.push({ id: `group:${key}`, title: q.title, surfaceIds: q.ids, every: 30, busy: 0 });
  return out;
}

const DAY = 86_400_000;

/** The unit most overdue for its turn, or null when none is due. Never reviewed counts as long overdue, busiest first. */
export function nextUnit(all: readonly Unit[], lastReviewed: Readonly<Record<string, string>>, now: Date): Unit | null {
  const overdue = (u: Unit): number => {
    const last = lastReviewed[u.id];
    return last ? (now.getTime() - Date.parse(last)) / DAY / u.every : 100 - u.every;
  };
  const due = all.map((u) => ({ u, o: overdue(u) })).filter((x) => x.o >= 1).sort((a, b) => b.o - a.o || b.u.busy - a.u.busy || a.u.id.localeCompare(b.u.id));
  return due[0]?.u ?? null;
}
