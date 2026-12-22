/**
 * The reads behind /now and the landing page's live strip. Aggregates only;
 * see now.ts for what may and may not be shown. Each part is memoised,
 * timeboxed and failure-tolerant on its own, so one dead source is a dash on
 * one tile, never a slow page.
 */
import { and, desc, eq, gte, inArray, lt, sql } from 'drizzle-orm';
import type { AnyPgColumn } from 'drizzle-orm/pg-core';
import { db } from '$lib/db';
import { agentActions, claudeSessions, conversations, jkaiToolTraces, newsReads, newsStories, projectVisibility, workflowRuns, workflows } from '$lib/db/schema';
import { countedRuns } from '$lib/workflows-client/day.server';
import { getAllPosts } from '$lib/blog';
import { localToday } from '$lib/constants/health-day';
import { NEWS_SOURCE_LABELS, NEWS_SOURCES, type NewsSource } from '$lib/constants/news-sources';
import { getOwnerEmails } from '$lib/server/access';
import { memoised } from '$lib/server/memo';
import { PROJECT_CARDS } from '$lib/projects/cards';
import { isProjectPublic, resolveVisibilityMap } from '$lib/projects/visibility';
import { getUmami } from '$lib/umami/client';
import { fillDays, minusDays, minusViews, modelShares, topPages, without, type NowBuilt, type NowFigures, type NowMachines, type NowNews, type NowSite, type PageNames } from './now';

const MIN = 60_000;
const BUDGET_MS = 1500;
const WINDOW_DAYS = 28;

/** The pages the public may see named: open projects, published posts, and the fixed pages. */
export async function publicPageNames(): Promise<PageNames> {
  const [rows, posts] = await Promise.all([
    db.select({ projectKey: projectVisibility.projectKey, isPublic: projectVisibility.isPublic }).from(projectVisibility),
    getAllPosts(),
  ]);
  const visibility = resolveVisibilityMap(rows);
  const names = new Map<string, { label: string; href: string }>([
    ['/health', { label: 'Health', href: '/health' }],
    ['/blog', { label: 'Writing', href: '/blog' }],
    ['/rambler', { label: 'The rambler', href: '/rambler' }],
    ['/now', { label: 'Now', href: '/now' }],
  ]);
  for (const c of PROJECT_CARDS) {
    if (isProjectPublic(visibility, c.key)) names.set(c.href.replace(/(.)\/$/, '$1'), { label: c.title.split(/\s+[—–]\s+/)[0], href: c.href });
  }
  for (const p of posts) names.set(`/blog/${p.slug}`, { label: p.title, href: `/blog/${p.slug}` });
  return names;
}

const NO_SITE: Omit<NowSite, 'here'> = { day: null, month: null, daily: [], top: [] };

export const siteTotals = memoised<Omit<NowSite, 'here'>>(
  async (now) => {
    const umami = getUmami();
    if (!umami) return NO_SITE;
    // Everyone, then me, then the difference: a fifth of the views are mine.
    const read = (who?: string) =>
      Promise.all([umami.getSiteStats(1, who), umami.getSiteStats(WINDOW_DAYS, who), umami.getSiteDaily(WINDOW_DAYS, who), umami.getTopPaths(WINDOW_DAYS, 200, who)]);
    const [[day, month, daily, paths], mine, names] = await Promise.all([read(), read('owner'), publicPageNames()]);
    // One missing answer and the sums are wrong: my visits would be printed as
    // other people's. Throwing keeps the last good figures instead.
    if (!day || !month || !daily || !paths || !mine[0] || !mine[1] || !mine[2] || !mine[3]) throw new Error('Umami did not answer in full');
    return {
      day: without(day, mine[0]),
      month: without(month, mine[1]),
      daily: fillDays(minusDays(daily, mine[2]), localToday(now), WINDOW_DAYS),
      top: topPages(minusViews(paths, mine[3]), names, 40),
    };
  },
  { name: 'now: site totals', ttlMs: 5 * MIN, staleMs: 60 * MIN, budgetMs: BUDGET_MS, fallback: NO_SITE },
);

const siteHere = memoised<number | null>(
  async () => {
    const umami = getUmami();
    if (!umami) return null;
    const [all, mine] = await Promise.all([umami.getRecentVisitors(5), umami.getRecentVisitors(5, 'owner')]);
    return all === null || mine === null ? null : Math.max(0, all - mine);
  },
  { name: 'now: here', ttlMs: 30_000, staleMs: 2 * MIN, budgetMs: 800, fallback: null },
);

/** Last midnight in London, whatever timezone the database keeps; see the rule in now.ts. */
const DAY_START = sql`(date_trunc('day', now() at time zone 'Europe/London') at time zone 'Europe/London')`;
const daysTo = (at: AnyPgColumn, days: number) => and(gte(at, sql`${DAY_START} - make_interval(days => ${days}::int)`), lt(at, DAY_START));

const machines = memoised<NowMachines | null>(
  async () => {
    const calls = and(eq(agentActions.actionType, 'llm_call'), daysTo(agentActions.createdAt, 7));
    const [[sums], models, [runs], [jkai]] = await Promise.all([
      db
        .select({
          week: sql<number>`count(*)::int`,
          yesterday: sql<number>`(count(*) filter (where ${agentActions.createdAt} >= ${DAY_START} - interval '1 day'))::int`,
          tokens: sql<string>`(coalesce(sum(${agentActions.tokensInput}), 0) + coalesce(sum(${agentActions.tokensOutput}), 0))::bigint`,
        })
        .from(agentActions)
        .where(calls),
      db.select({ model: agentActions.model, calls: sql<number>`count(*)::int` }).from(agentActions).where(calls).groupBy(agentActions.model),
      db
        .select({
          runs: sql<number>`count(*)::int`,
          // What the desk calls trouble (`wentWrong` in workflows-client/day).
          bad: sql<number>`(count(*) filter (where ${workflowRuns.status} in ('failed', 'completed_with_errors')))::int`,
          distinct: sql<number>`count(distinct ${workflowRuns.workflowId})::int`,
        })
        .from(workflowRuns)
        .innerJoin(workflows, eq(workflows.id, workflowRuns.workflowId))
        .where(and(countedRuns(), daysTo(workflowRuns.startedAt, 7))),
      // The owner's chats only: a member's use of jkai is not mine to publish.
      db
        .select({
          steps: sql<number>`coalesce(sum(${jkaiToolTraces.stepCount}), 0)::int`,
          errors: sql<number>`coalesce(sum(${jkaiToolTraces.errorCount}), 0)::int`,
        })
        .from(jkaiToolTraces)
        .innerJoin(conversations, eq(conversations.id, jkaiToolTraces.conversationId))
        .where(and(eq(conversations.principalId, 'owner'), daysTo(jkaiToolTraces.createdAt, 7))),
    ]);
    return {
      callsYesterday: sums?.yesterday ?? 0,
      callsWeek: sums?.week ?? 0,
      tokensWeek: Number(sums?.tokens ?? 0),
      models: modelShares(models),
      runsWeek: runs?.runs ?? 0,
      workflows: runs?.distinct ?? 0,
      clean: runs?.runs ? 1 - runs.bad / runs.runs : null,
      jkaiSteps: jkai?.steps ?? 0,
      jkaiClean: jkai?.steps ? Math.max(0, 1 - jkai.errors / jkai.steps) : null,
    };
  },
  { name: 'now: machines', ttlMs: 10 * MIN, staleMs: 60 * MIN, budgetMs: BUDGET_MS, fallback: null, holdBy: localToday },
);

/** Counts from the session log, held for the day because a session begun yesterday goes on counting: never a title, a project, a start time or a cost. */
const built = memoised<NowBuilt | null>(
  async () => {
    const [row] = await db
      .select({ sessions: sql<number>`count(*)::int`, toolCalls: sql<number>`coalesce(sum(${claudeSessions.toolCallCount}), 0)::int` })
      .from(claudeSessions)
      .where(daysTo(claudeSessions.startedAt, 28));
    return row?.sessions ? row : null;
  },
  { name: 'now: built', ttlMs: 30 * MIN, staleMs: 120 * MIN, budgetMs: BUDGET_MS, fallback: null, holdBy: localToday },
);

const isSource = (s: string): s is NewsSource => (NEWS_SOURCES as readonly string[]).includes(s);

// Stories are fetched when someone opens the desk, so these are held for the day too.
const news = memoised<NowNews | null>(
  async () => {
    const [[counts], [read], talked] = await Promise.all([
      db
        .select({
          total: sql<number>`count(*)::int`,
          day: sql<number>`(count(*) filter (where ${newsStories.firstSeenAt} >= ${DAY_START} - interval '1 day'))::int`,
          feeds: sql<number>`(count(distinct ${newsStories.source}) filter (where ${newsStories.firstSeenAt} >= ${DAY_START} - interval '7 days'))::int`,
        })
        .from(newsStories)
        .where(lt(newsStories.firstSeenAt, DAY_START)),
      db.select({ n: sql<number>`count(*)::int` }).from(newsReads).where(and(inArray(newsReads.ownerKey, getOwnerEmails()), daysTo(newsReads.firstReadAt, 30))),
      // Ranked by the public's own comment counts, never by my interests: the
      // order must not say what I am following.
      db
        .select({ title: newsStories.title, url: newsStories.url, source: newsStories.source, comments: newsStories.commentCount })
        .from(newsStories)
        .where(daysTo(newsStories.firstSeenAt, 1))
        .orderBy(desc(newsStories.commentCount), desc(newsStories.firstSeenAt))
        .limit(5),
    ]);
    return {
      day: counts?.day ?? 0,
      total: counts?.total ?? 0,
      feeds: counts?.feeds ?? 0,
      readMonth: read?.n ?? 0,
      talked: talked
        .filter((s) => /^https?:\/\//.test(s.url))
        .map((s) => ({ ...s, source: isSource(s.source) ? NEWS_SOURCE_LABELS[s.source] : s.source })),
    };
  },
  { name: 'now: news', ttlMs: 5 * MIN, staleMs: 60 * MIN, budgetMs: BUDGET_MS, fallback: null, holdBy: localToday },
);

export async function loadNow(now = new Date()): Promise<NowFigures> {
  const [totals, here, m, n, b] = await Promise.all([siteTotals(now), siteHere(now), machines(now), news(now), built(now)]);
  return { at: now.toISOString(), site: { ...totals, top: totals.top.slice(0, 6), here }, machines: m, news: n, built: b };
}

/** The open projects other people opened most this month, for /projects. */
export async function popularProjects(limit: number, now = new Date()): Promise<{ label: string; href: string }[]> {
  const { top } = await siteTotals(now);
  return top.filter((p) => p.href.startsWith('/projects/')).slice(0, limit).map(({ label, href }) => ({ label, href }));
}
