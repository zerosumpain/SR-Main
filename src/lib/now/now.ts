/**
 * The public "now" figures: what the site, the machines behind it and its
 * owner are doing, as numbers anyone may read. Shapes and pure helpers only;
 * the reads are in now.server.ts.
 *
 * The landing showcase's rules hold here too ($lib/landing/showcase):
 *   - counts, totals and shares only. Never a note, a workflow's name, a
 *     person, a coordinate or an address; a place is a town;
 *   - null means "not answering" and is drawn as a dash, never as 0;
 *   - nothing that says whether anyone is out, asleep or away, or at a
 *     keyboard. This feed is public and can be polled, so a rolling total
 *     gives away the moment each thing happens: anything I can set off by hand
 *     (AI calls, workflow runs, jkai, agent sessions, stories I opened, notes I
 *     rated) stops at last midnight in London and is held until the next one
 *     (`holdBy`). So do the stories gathered: the desk fetches when someone
 *     opens it. Only visits and releases run up to now.
 *
 * Decided on 21 December 2026, so the next figure does not reopen it:
 *   ask John first: what the AI costs, how many emails are read, a count of
 *     towns visited (a new name says he is away, however late it is added);
 *   never: news topics he follows, anything about the family or the house,
 *     titles, prompts, tool or workflow names, senders, when an agent session
 *     started, how long a source has been quiet.
 */
import type { DailyView, PathViews } from '$lib/umami/client';

export interface NowSite {
  /** Visitors in the last five minutes, me left out: a lone 1 must not mean I am up. */
  here: number | null;
  /** The last 24 hours, and the last 28 days. */
  day: { views: number; visitors: number } | null;
  month: { views: number; visitors: number } | null;
  /** Views a day for 28 days, oldest first, gaps filled with 0. */
  daily: { date: string; count: number }[];
  /** The most viewed public pages this month, by name. */
  top: { label: string; href: string; views: number }[];
}
export interface NowMachines {
  /** Model calls yesterday and in the 7 days to last midnight, and that week's tokens. */
  callsYesterday: number;
  callsWeek: number;
  tokensWeek: number;
  /** Which models did the work this week: share of calls, largest first. */
  models: { name: string; share: number }[];
  /** Real workflow runs in the 7 days to last midnight ($lib/workflows-client/day.server, countedRuns). */
  runsWeek: number;
  workflows: number;
  /** Share of those runs with no error, 0..1. One that was called off, or was still going, did not go wrong. */
  clean: number | null;
  /** Tool calls jkai made for me in the same week, and the share that worked. */
  jkaiSteps: number;
  jkaiClean: number | null;
}
export interface NowNews {
  /** Stories gathered yesterday, and kept in all by last midnight. */
  day: number;
  total: number;
  /** Feeds that brought something in, in the 7 days to last midnight. */
  feeds: number;
  /** Stories I opened for the first time in the 30 days to last midnight. */
  readMonth: number;
  /** The most discussed of yesterday's stories: public headlines, picked by the public's comments. */
  talked: { title: string; url: string; source: string; comments: number }[];
}
export interface NowBuilt {
  /** Coding-agent sessions in the 28 days to last midnight, and the tool calls they made. */
  sessions: number;
  toolCalls: number;
}
export interface NowFigures {
  at: string;
  site: NowSite;
  machines: NowMachines | null;
  news: NowNews | null;
  built: NowBuilt | null;
}

/** What the public may be told a path is called: absent means "leave it out". */
export type PageNames = ReadonlyMap<string, { label: string; href: string }>;

const clean = (path: string): string => path.split(/[?#]/)[0].replace(/(.)\/$/, '$1');

/**
 * The most viewed pages, by name. An address is only ever shown through
 * `names`: raw paths carry share tokens and private slugs, so one that is not
 * on the list is dropped, not printed. A deep page counts towards its owner.
 */
export function topPages(rows: readonly PathViews[], names: PageNames, limit: number): NowSite['top'] {
  const sums = new Map<string, number>();
  for (const row of rows) {
    let at = clean(row.path);
    while (at && !names.has(at)) at = at.slice(0, at.lastIndexOf('/'));
    if (at) sums.set(at, (sums.get(at) ?? 0) + row.views);
  }
  return [...sums]
    .filter(([, views]) => views > 0)
    .sort((a, b) => b[1] - a[1])
    .slice(0, limit)
    .map(([path, views]) => ({ ...names.get(path)!, views }));
}

/** Everyone's figures with the owner's own taken off, never below nought. */
export function without<T extends { pageviews: number; visitors: number }>(all: T | null, mine: T | null): { views: number; visitors: number } | null {
  if (!all || !mine) return null;
  return { views: Math.max(0, all.pageviews - mine.pageviews), visitors: Math.max(0, all.visitors - mine.visitors) };
}
export function minusViews(all: readonly PathViews[], mine: readonly PathViews[]): PathViews[] {
  const own = new Map(mine.map((r) => [r.path, r.views]));
  return all.map((r) => ({ path: r.path, views: Math.max(0, r.views - (own.get(r.path) ?? 0)) }));
}
export function minusDays(all: readonly DailyView[], mine: readonly DailyView[]): DailyView[] {
  const own = new Map(mine.map((r) => [r.date, r.count]));
  return all.map((r) => ({ date: r.date, count: Math.max(0, r.count - (own.get(r.date) ?? 0)) }));
}

/** The "here now" figure in words, for the person reading it: they are one of the visitors. */
export function hereWords(here: number | null): { value: string; sub: string } {
  if (here === null) return { value: '—', sub: "the counter isn't answering" };
  return here < 2 ? { value: '1', sub: 'just you, by the look of it' } : { value: compact(here), sub: 'people reading, you included' };
}

/** The five figures the landing page's strip shows, in order. `value` is null when its source is not answering. */
export function stripFigures(f: NowFigures): { label: string; value: string | null; sub: string }[] {
  const here = hereWords(f.site.here);
  const some = (n: number | null | undefined) => (n === null || n === undefined ? null : compact(n));
  return [
    { label: 'Here now', value: f.site.here === null ? null : here.value, sub: here.sub },
    { label: 'Page views', value: some(f.site.day?.views), sub: 'in 24 hours' },
    { label: 'AI calls', value: some(f.machines?.callsYesterday), sub: 'yesterday' },
    { label: 'Workflow runs', value: some(f.machines?.runsWeek), sub: 'in the last week' },
    { label: 'Stories gathered', value: some(f.news?.day), sub: 'yesterday' },
  ];
}

/** "99%", and never "100%" while anything is short of it. */
export function percent(v: number | null | undefined): string {
  if (v === null || v === undefined) return '—';
  const r = Math.round(v * 100);
  return `${r === 100 && v < 1 ? 99 : r === 0 && v > 0 ? 1 : r}%`;
}

/** `days` days ending `today` (YYYY-MM-DD), with 0 for a day nobody came. */
export function fillDays(rows: readonly { date: string; count: number }[], today: string, days: number): NowSite['daily'] {
  const by = new Map(rows.map((r) => [r.date, r.count]));
  const end = Date.parse(`${today}T12:00:00Z`);
  return Array.from({ length: days }, (_, i) => {
    const date = new Date(end - (days - 1 - i) * 86_400_000).toISOString().slice(0, 10);
    return { date, count: by.get(date) ?? 0 };
  });
}

/** "anthropic/claude-haiku-4.5:beta" reads as "claude haiku 4.5". */
export function modelName(id: string): string {
  return id.split('/').pop()!.split(':')[0].replace(/-(\d{8})$/, '').replace(/-/g, ' ').replace(/(\d) (\d)\b/g, '$1.$2');
}

/** Largest first; everything past `keep` is one "others" line. */
export function modelShares(rows: readonly { model: string | null; calls: number }[], keep = 4): NowMachines['models'] {
  const total = rows.reduce((n, r) => n + r.calls, 0);
  if (!total) return [];
  const by = new Map<string, number>();
  for (const r of rows) {
    const name = r.model ? modelName(r.model) : 'unnamed';
    by.set(name, (by.get(name) ?? 0) + r.calls);
  }
  const sorted = [...by].sort((a, b) => b[1] - a[1]);
  const head = sorted.slice(0, keep).map(([name, calls]) => ({ name, share: calls / total }));
  const rest = sorted.slice(keep).reduce((n, [, calls]) => n + calls, 0);
  return rest ? [...head, { name: 'others', share: rest / total }] : head;
}

/** 1,234 · 12.3k · 4.5m, for a figure that has to fit a tile. */
export function compact(n: number | null | undefined): string {
  if (n === null || n === undefined) return '—';
  if (n < 10_000) return n.toLocaleString('en-GB');
  if (n < 999_500) return `${(n / 1000).toFixed(n < 99_950 ? 1 : 0).replace(/\.0$/, '')}k`;
  return `${(n / 1_000_000).toFixed(1).replace(/\.0$/, '')}m`;
}
