/**
 * Owner read model over the release log.
 *
 * The counterpart to ./public. That module answers "what may an anonymous
 * visitor be told"; this one answers "everything, filtered". Both feed the ONE
 * page at /releases, which renders whichever payload its loader built — the
 * split lives in the loader and never in the template, because `{#if owner}`
 * still ships the bytes to the browser.
 *
 * Lifted out of /admin/ops/releases/+page.server.ts when that page was folded
 * into /releases (2026-09-07). A module rather than loader code so the route
 * stays a thin two-branch switch, and so the aggregation can be exercised
 * without rendering a page.
 */
import { and, asc, desc, eq, gte, ilike, inArray, lt, or, sql } from 'drizzle-orm';
import { db } from '$lib/db';
import { releases, releaseItems } from '$lib/db/schema';
import { correctedFacts, correctedStats } from './corrected-facts';
import type { CommitFact, FileFact, ReleaseItemKind, ReleaseStats } from './types';

export const CONSOLE_PAGE_SIZE = 25;

export interface ConsoleFilters {
  /** `owner/name`, or 'all'. Owner console only; the public record is SR-Main's. */
  repo: string;
  kind: string;
  impact: string;
  via: string;
  q: string;
  from: string;
  to: string;
  page: number;
}

function dateParam(value: string | null): string {
  if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return '';
  const day = new Date(`${value}T00:00:00Z`);
  return Number.isNaN(day.getTime()) || day.toISOString().slice(0, 10) !== value ? '' : value;
}

/** URL filters shared by the owner and public reads. Dates are inclusive UTC days. */
export function parseConsoleFilters(url: URL): ConsoleFilters {
  let from = dateParam(url.searchParams.get('from'));
  let to = dateParam(url.searchParams.get('to'));
  if (from && to && from > to) [from, to] = [to, from];
  const repo = url.searchParams.get('repo') || 'all';
  return {
    repo: repo === 'all' || /^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(repo) ? repo : 'all',
    kind: url.searchParams.get('kind') || 'all',
    impact: url.searchParams.get('impact') || 'all',
    via: url.searchParams.get('via') || 'all',
    q: (url.searchParams.get('q') || '').trim(),
    from,
    to,
    page: Math.max(0, parseInt(url.searchParams.get('page') || '0', 10) || 0),
  };
}

/**
 * One week of the cadence chart. Both audiences render the same shape: deploys
 * that landed, and the capabilities those deploys carried. For the public
 * branch `shipped` counts only publicly-describable items, so the lower series
 * never implies work the page may not name.
 */
export interface CadenceWeek {
  /** `YYYY-Www`, ISO week. */
  week: string;
  deploys: number;
  shipped: number;
  insertions: number;
  deletions: number;
  /** What the week's deploys carried, counted by kind. Sums to `shipped`. */
  kinds?: Record<string, number>;
}

/** One day of the log: every matching deploy, not only the ones on this page. */
export interface ConsoleDay {
  deploys: number;
  insertions: number;
  deletions: number;
}

/** The newest release of all, whatever the filters say: the one the cover shows. */
export interface LatestRelease {
  title: string;
  version: string;
  deployedAt: string;
  /** `owner/name`; null on the public page, which has only the one repository. */
  repo: string | null;
}

/** The weeks the cover draws: a little over a year. */
export const YARD_WEEKS = 60;

export interface ConsoleItem {
  id: number;
  kind: ReleaseItemKind;
  impact: string;
  title: string;
  summary: string;
  confidence: string;
  includes: string[];
  excludes: string[];
  surfaces: string[];
  files: string[];
  commits: string[];
}

export interface ConsoleRelease {
  id: number;
  /** `owner/name` of the repository that shipped it. */
  repo: string;
  version: string;
  sha: string;
  shortSha: string;
  prevSha: string | null;
  via: string;
  deployedAt: Date;
  title: string | null;
  summary: string | null;
  summaryStatus: string;
  summaryError: string | null;
  summaryModel: string | null;
  kinds: ReleaseItemKind[];
  stats: ReleaseStats;
  commits: CommitFact[];
  files: FileFact[];
  items: ConsoleItem[];
  itemCount: number;
  corrected: boolean;
}

export interface ConsoleTotals {
  releases: number;
  commits: number;
  files: number;
  insertions: number;
  deletions: number;
  pending: number;
  failed: number;
  minDate: string | null;
  maxDate: string | null;
}

export interface ConsolePayload {
  filters: ConsoleFilters;
  totals: ConsoleTotals;
  vias: { via: string; count: number }[];
  /** Every repository with recorded releases, busiest first: the picker's options. */
  repos: { repo: string; count: number }[];
  /** Changes by kind in the chosen dates, most first. */
  kindDist: { kind: string; count: number }[];
  /** Every week that matches, whatever the dates: they pick from it, they don't shrink it. */
  cadence: CadenceWeek[];
  /** The days on this page, by `YYYY-MM-DD` (UTC), counted over the whole filtered set. */
  days: Record<string, ConsoleDay>;
  latest: LatestRelease | null;
  items: ConsoleRelease[];
  hasMore: boolean;
}

/** ISO-8601 week label, `YYYY-Www` — the Thursday rule, so weeks never split a year twice. */
export function weekKey(d: Date): string {
  const dt = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
  const day = (dt.getUTCDay() + 6) % 7;
  dt.setUTCDate(dt.getUTCDate() - day + 3);
  const firstThursday = new Date(Date.UTC(dt.getUTCFullYear(), 0, 4));
  const week =
    1 +
    Math.round(
      ((dt.getTime() - firstThursday.getTime()) / 86400000 - 3 + ((firstThursday.getUTCDay() + 6) % 7)) / 7,
    );
  return `${dt.getUTCFullYear()}-W${String(week).padStart(2, '0')}`;
}

/**
 * Roll a dense day series up into the weekly shape the chart draws.
 *
 * The public payload's cadence is per-DAY over a 400-day range, which is far
 * more columns than the mark can carry; the owner's aggregate is per-week
 * already. Rolling the public one up here is what lets both audiences share one
 * chart component instead of two.
 */
export function weeklyCadence(
  days: { date: string; count: number; shipped: number; insertions?: number; deletions?: number; kinds?: Record<string, number> }[],
  keep = 40,
): CadenceWeek[] {
  if (!days.length) return [];
  const by = new Map<string, CadenceWeek>();
  for (const d of days) {
    const key = weekKey(new Date(`${d.date}T00:00:00Z`));
    const row = by.get(key);
    if (row) {
      row.deploys += d.count;
      row.shipped += d.shipped;
      row.insertions += d.insertions ?? 0;
      row.deletions += d.deletions ?? 0;
      if (d.kinds) {
        row.kinds ??= {};
        for (const [kind, n] of Object.entries(d.kinds)) row.kinds[kind] = (row.kinds[kind] ?? 0) + n;
      }
    } else {
      by.set(key, {
        week: key, deploys: d.count, shipped: d.shipped,
        insertions: d.insertions ?? 0, deletions: d.deletions ?? 0,
        ...(d.kinds ? { kinds: { ...d.kinds } } : {}),
      });
    }
  }
  const dates = days.map((day) => day.date).sort();
  const cursor = new Date(`${dates[0]}T00:00:00Z`);
  cursor.setUTCDate(cursor.getUTCDate() - ((cursor.getUTCDay() + 6) % 7));
  const last = dates[dates.length - 1];
  const weeks: CadenceWeek[] = [];
  while (cursor.toISOString().slice(0, 10) <= last) {
    const week = weekKey(cursor);
    weeks.push(by.get(week) ?? { week, deploys: 0, shipped: 0, insertions: 0, deletions: 0 });
    cursor.setUTCDate(cursor.getUTCDate() + 7);
  }
  return weeks.slice(-keep);
}

export async function getReleaseConsole(filters: ConsoleFilters): Promise<ConsolePayload> {
  const { repo, kind, impact, via, q, from, to, page } = filters;

  const clauses = [];
  if (repo !== 'all') clauses.push(eq(releases.repo, repo));
  if (via !== 'all') clauses.push(eq(releases.via, via));
  const dated = [];
  if (from) dated.push(gte(releases.deployedAt, new Date(`${from}T00:00:00Z`)));
  if (to) {
    const nextDay = new Date(`${to}T00:00:00Z`);
    nextDay.setUTCDate(nextDay.getUTCDate() + 1);
    dated.push(lt(releases.deployedAt, nextDay));
  }
  // kind/impact live on the items, so both filter the release by "has an item
  // matching". `kinds` is denormalised onto the release specifically so the kind
  // filter is an index-friendly containment test rather than a join.
  if (kind !== 'all') clauses.push(sql`${releases.kinds} @> ${JSON.stringify([kind])}::jsonb`);
  if (impact !== 'all') {
    clauses.push(
      sql`exists (select 1 from release_items ri where ri.release_id = ${releases.id} and ri.impact = ${impact})`,
    );
  }
  if (q) {
    const like = `%${q}%`;
    clauses.push(
      or(
        ilike(releases.title, like),
        ilike(releases.summary, like),
        ilike(releases.version, like),
        ilike(releases.shortSha, like),
        sql`exists (select 1 from release_items ri where ri.release_id = ${releases.id} and (ri.title ilike ${like} or ri.summary ilike ${like}))`,
      ),
    );
  }
  const anyDate = clauses.length ? and(...clauses) : undefined;
  const where = clauses.length || dated.length ? and(...clauses, ...dated) : undefined;

  // ── aggregates over the whole (filtered) set ──
  // Read without the dates: the weekly drawing keeps every week, so picking one
  // marks it instead of leaving it alone on the page. The totals below apply them.
  const [agg, itemDayRows, viaRows, latestRows, repoRows] = await Promise.all([
    db
      .select({
        id: releases.id,
        sha: releases.sha,
        deployedAt: releases.deployedAt,
        via: releases.via,
        stats: releases.stats,
        summaryStatus: releases.summaryStatus,
      })
      .from(releases)
      .where(anyDate),
    // Changes per day and kind over the same filtered set, so the chart's lower
    // series answers "what did those deploys carry" rather than a second,
    // unrelated question. Grouped in Postgres — the ids are not needed here and
    // an `inArray` over 400-odd of them is a binding trap.
    db
      .select({
        day: sql<string>`to_char(${releases.deployedAt} at time zone 'UTC', 'YYYY-MM-DD')`,
        kind: releaseItems.kind,
        n: sql<number>`count(*)::int`,
      })
      .from(releaseItems)
      .innerJoin(releases, eq(releases.id, releaseItems.releaseId))
      // Only the changes asked for: a release that matches on one fix may
      // have carried three features too.
      .where(and(
        anyDate,
        kind !== 'all' ? eq(releaseItems.kind, kind) : undefined,
        impact !== 'all' ? eq(releaseItems.impact, impact) : undefined,
      ))
      .groupBy(sql`1`, releaseItems.kind),
    db
      .select({ via: releases.via, n: sql<number>`count(*)::int` })
      .from(releases)
      .groupBy(releases.via)
      .orderBy(sql`count(*) desc`),
    db
      .select({ title: releases.title, version: releases.version, deployedAt: releases.deployedAt, repo: releases.repo, commits: releases.commits })
      .from(releases)
      .orderBy(desc(releases.deployedAt), desc(releases.id))
      .limit(1),
    // The picker's options come from the whole table, never the filtered set,
    // for the reason the public kind picker gives: options derived from the
    // current filter shrink to the choice already made.
    db
      .select({ repo: releases.repo, n: sql<number>`count(*)::int` })
      .from(releases)
      .groupBy(releases.repo)
      .orderBy(sql`count(*) desc`),
  ]);

  let commits = 0;
  let files = 0;
  let insertions = 0;
  let deletions = 0;
  let pending = 0;
  let failed = 0;
  const deploysByDay = new Map<string, number>();
  const churnByDay = new Map<string, { insertions: number; deletions: number }>();
  let minDate: string | null = null;
  let maxDate: string | null = null;

  let matched = 0;

  for (const r of agg) {
    const s = correctedStats(r.sha,
      (r.stats as ReleaseStats) ?? { commits: 0, files: 0, insertions: 0, deletions: 0, prs: [] });
    const iso = new Date(r.deployedAt).toISOString().slice(0, 10);
    deploysByDay.set(iso, (deploysByDay.get(iso) ?? 0) + 1);
    const churn = churnByDay.get(iso) ?? { insertions: 0, deletions: 0 };
    churn.insertions += s.insertions || 0;
    churn.deletions += s.deletions || 0;
    churnByDay.set(iso, churn);
    // Everything from here on is about the chosen dates only.
    if ((from && iso < from) || (to && iso > to)) continue;
    matched += 1;
    commits += s.commits || 0;
    files += s.files || 0;
    insertions += s.insertions || 0;
    deletions += s.deletions || 0;
    if (r.summaryStatus === 'pending') pending += 1;
    if (r.summaryStatus === 'failed') failed += 1;
    if (minDate === null || iso < minDate) minDate = iso;
    if (maxDate === null || iso > maxDate) maxDate = iso;
  }

  const kindsByDay = new Map<string, Record<string, number>>();
  const kindCounts: Record<string, number> = {};
  for (const r of itemDayRows) {
    if ((!from || r.day >= from) && (!to || r.day <= to)) kindCounts[r.kind] = (kindCounts[r.kind] ?? 0) + r.n;
    const kinds = kindsByDay.get(r.day) ?? {};
    kinds[r.kind] = (kinds[r.kind] ?? 0) + r.n;
    kindsByDay.set(r.day, kinds);
  }
  const cadence = weeklyCadence(
    [...deploysByDay.keys()].map((date) => ({
      date,
      count: deploysByDay.get(date) ?? 0,
      shipped: Object.values(kindsByDay.get(date) ?? {}).reduce((n, k) => n + k, 0),
      kinds: kindsByDay.get(date) ?? {},
      insertions: churnByDay.get(date)?.insertions ?? 0,
      deletions: churnByDay.get(date)?.deletions ?? 0,
    })),
    YARD_WEEKS,
  );

  const kindDist = Object.entries(kindCounts)
    .sort((a, b) => b[1] - a[1])
    .map(([k, count]) => ({ kind: k, count }));

  // ── the current page of releases ──
  const rows = await db
    .select()
    .from(releases)
    .where(where)
    .orderBy(desc(releases.deployedAt), desc(releases.id))
    .limit(CONSOLE_PAGE_SIZE)
    .offset(page * CONSOLE_PAGE_SIZE);

  const ids = rows.map((r) => r.id);
  const itemRows = ids.length
    ? await db
        .select()
        .from(releaseItems)
        .where(inArray(releaseItems.releaseId, ids))
        .orderBy(asc(releaseItems.releaseId), asc(releaseItems.ordinal))
    : [];
  const itemsByRelease: Record<number, typeof itemRows> = {};
  for (const it of itemRows) (itemsByRelease[it.releaseId] ??= []).push(it);

  // jsonb columns arrive as `unknown`; resolve every cast here so the page
  // template stays free of them.
  const items: ConsoleRelease[] = rows.map((r) => {
    const facts = correctedFacts(
      r.sha,
      r.prevSha,
      (r.commits as CommitFact[]) ?? [],
      (r.files as FileFact[]) ?? [],
    );
    return {
      id: r.id,
      repo: r.repo,
      version: r.version,
      sha: r.sha,
      shortSha: r.shortSha,
      prevSha: facts.prevSha,
      via: r.via,
      deployedAt: r.deployedAt,
      title: r.title,
      summary: r.summary,
      summaryStatus: r.summaryStatus,
      summaryError: r.summaryError,
      summaryModel: r.summaryModel,
      kinds: ((r.kinds as string[]) || []) as ReleaseItemKind[],
      stats: correctedStats(
        r.sha,
        (r.stats as ReleaseStats) ?? { commits: 0, files: 0, insertions: 0, deletions: 0, prs: [] },
      ),
      // Commit bodies are only read inside the detail modal; trimming them here
      // keeps a 25-release page from shipping ~1MB of prose.
      commits: facts.commits.map((c) => ({
        ...c,
        body: c.body && c.body.length > 600 ? c.body.slice(0, 600) + '…' : c.body,
      })),
      files: facts.files,
      items: (itemsByRelease[r.id] || [])
        .filter((it) => (kind === 'all' || it.kind === kind) && (impact === 'all' || it.impact === impact))
        .map((it) => ({
          id: it.id,
          kind: it.kind as ReleaseItemKind,
          impact: it.impact,
          title: it.title,
          summary: it.summary,
          confidence: it.confidence,
          includes: (it.includes as string[]) || [],
          excludes: (it.excludes as string[]) || [],
          surfaces: (it.surfaces as string[]) || [],
          files: (it.files as string[]) || [],
          commits: (it.commits as string[]) || [],
        })),
      itemCount: (itemsByRelease[r.id] || []).length,
      corrected: facts.corrected,
    };
  });

  const days: Record<string, ConsoleDay> = {};
  for (const r of rows) {
    const date = new Date(r.deployedAt).toISOString().slice(0, 10);
    days[date] ??= { deploys: deploysByDay.get(date) ?? 0, ...(churnByDay.get(date) ?? { insertions: 0, deletions: 0 }) };
  }
  const newest = latestRows[0];

  return {
    filters,
    totals: {
      releases: matched,
      commits,
      files,
      insertions,
      deletions,
      pending,
      failed,
      minDate,
      maxDate,
    },
    vias: viaRows.map((v) => ({ via: v.via, count: v.n })),
    repos: repoRows.map((r) => ({ repo: r.repo, count: r.n })),
    kindDist,
    cadence,
    days,
    latest: newest
      ? {
          title: newest.title ?? (newest.commits as CommitFact[])?.[0]?.subject ?? newest.version,
          version: newest.version,
          deployedAt: new Date(newest.deployedAt).toISOString(),
          repo: newest.repo,
        }
      : null,
    items,
    hasMore: (page + 1) * CONSOLE_PAGE_SIZE < matched,
  };
}
