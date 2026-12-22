/**
 * What the admin overview says to its owner. Everything here is a stored
 * reading from Main's own database: no provider is contacted, so the page
 * opens whole. The machines, which do need asking, load themselves lower down.
 *
 * Each read stands alone and has a deadline. One that fails becomes a line
 * saying so, never a figure and never "all clear".
 */
import { and, desc, eq, gte, sql } from 'drizzle-orm';
import { db } from '$lib/db';
import { blogPosts, conversations, customTools, dependencyStatusSamples, orchestratorChats } from '$lib/db/schema';
import { listAdvisoryRuns } from '$lib/advisories/scan.server';
import { commentStatusCounts } from '$lib/blog/comments.server';
import { adminPages } from '$lib/components/admin/admin-nav';
import { attentionOf, type Attention } from '$lib/components/admin/attention';
import { needsYou } from '$lib/components/admin/needs-you';
import { isConfirmed } from '$lib/connectors/watch-core';
import { readMarks, readSweepAt } from '$lib/connectors/watch-store';
import { DAY_START, spendToday } from '$lib/costs/ledger.server';
import { loadHubCounts } from '$lib/daydream/hub-counts.server';
import { DEPENDENCIES, DEPENDENCY_POLL_INTERVAL_MS } from '$lib/dependencies/catalog';
import { listRequests } from '$lib/server/access-requests';
import { mostUsed } from '$lib/server/nav-usage';
import { wentWrong, workflowHref } from '$lib/workflows-client/day';
import { loadWorkflowDay } from '$lib/workflows-client/day.server';

const DEADLINE_MS = 2_500;

async function read<T>(name: string, load: () => Promise<T>): Promise<T | null> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      load(),
      new Promise<never>((_, no) => {
        timer = setTimeout(() => no(new Error(`no answer in ${DEADLINE_MS} ms`)), DEADLINE_MS);
      }),
    ]);
  } catch (err) {
    console.error(`[admin/overview] ${name}:`, err instanceof Error ? err.message : err);
    return null;
  } finally {
    clearTimeout(timer);
  }
}

async function connections() {
  const [marks, sweep] = await Promise.all([readMarks(), readSweepAt()]);
  return {
    checkedAt: sweep?.toISOString() ?? null,
    items: [...marks.values()]
      .filter(isConfirmed)
      .sort((a, b) => Number(b.auth) - Number(a.auth) || a.brokenSince.localeCompare(b.brokenSince))
      .map((m) => ({ id: m.key, label: m.label, auth: m.auth, since: m.brokenSince, hint: m.fixHint, href: m.fixUrl || '/admin/connections' })),
  };
}

/** Services whose latest check was red. Older than three rounds is "not known", as the panel says. */
async function services() {
  const rows = await db
    .selectDistinctOn([dependencyStatusSamples.dependencyId], { id: dependencyStatusSamples.dependencyId, status: dependencyStatusSamples.status })
    .from(dependencyStatusSamples)
    .where(gte(dependencyStatusSamples.checkedAt, new Date(Date.now() - 3 * DEPENDENCY_POLL_INTERVAL_MS)))
    .orderBy(dependencyStatusSamples.dependencyId, desc(dependencyStatusSamples.checkedAt));
  return { down: rows.filter((r) => r.status === 'red').map((r) => DEPENDENCIES.find((d) => d.id === r.id)?.label ?? r.id) };
}

async function advisories() {
  const [run] = await listAdvisoryRuns(1);
  if (!run) return 'none' as const;
  return { critical: run.counts.critical, high: run.counts.high, at: run.startedAt, ok: run.status !== 'failed' };
}

/** The owner's own messages: a member's chats are theirs. */
async function chat() {
  const [row] = await db
    .select({
      today: sql<number>`(count(*) filter (where ${orchestratorChats.createdAt} >= ${DAY_START}))::int`,
      last: sql<string | null>`max(${orchestratorChats.createdAt})`,
    })
    .from(orchestratorChats)
    .innerJoin(conversations, eq(conversations.id, orchestratorChats.conversationId))
    .where(and(eq(orchestratorChats.role, 'user'), eq(conversations.principalId, 'owner')));
  return { today: row?.today ?? 0, last: row?.last ? new Date(row.last).toISOString() : null };
}

async function counts() {
  const [[posts], [tools]] = await Promise.all([
    db.select({ drafts: sql<number>`(count(*) filter (where ${blogPosts.status} = 'draft'))::int` }).from(blogPosts),
    db.select({ on: sql<number>`(count(*) filter (where ${customTools.enabled}))::int` }).from(customTools),
  ]);
  return { drafts: posts?.drafts ?? 0, tools: tools?.on ?? 0 };
}

/** Everything "Needs you" is worked out from. */
async function readNeeds() {
  const [marks, down, day, runs, requests, comments, hub] = await Promise.all([
    read('connections', connections),
    read('services', services),
    read('workflows', loadWorkflowDay),
    read('advisories', advisories),
    read('requests', () => listRequests()),
    read('responses', commentStatusCounts),
    read('daydreams', () => loadHubCounts()),
  ]);
  const asking = requests?.filter((r) => r.status === 'pending');
  const needs = needsYou({
    connections: marks,
    services: down,
    workflows: day && {
      waiting: day.waiting.map((w) => ({ title: w.title, href: workflowHref(w.slug) })),
      failed: day.rows.filter(wentWrong).map((r) => ({ title: r.title, href: workflowHref(r.slug), error: r.error, finished: r.lastStatus === 'completed_with_errors' })),
    },
    advisories: runs,
    requests: asking ? { names: asking.map((r) => r.name || r.email) } : null,
    responses: comments && { held: comments.held },
    daydreams: hub && { toRate: hub.notesToRate, checks: hub.checks.waiting },
  });
  return { needs, day, comments, hub, asking };
}

/**
 * One reading, shared by the overview and the marks in the menu. On /admin both
 * ask in the same moment and must agree; on every other page the menu can use
 * one up to half a minute old, so moving about admin does not cost seven reads
 * a click.
 */
let held: { at: number; reading: ReturnType<typeof readNeeds> } | null = null;
const JUST_NOW_MS = 2_000;
const MENU_MS = 30_000;
function needsWithin(ms: number) {
  if (!held || Date.now() - held.at > ms) held = { at: Date.now(), reading: readNeeds() };
  return held.reading;
}

/** The marks for the admin menu. OWNER ONLY: the caller checks. */
export async function loadAttention(onOverview: boolean): Promise<Attention> {
  return attentionOf((await needsWithin(onOverview ? JUST_NOW_MS : MENU_MS)).needs.rows);
}

export async function loadOverview() {
  const pages = adminPages();
  const [{ needs, day, comments, hub, asking }, spend, talk, stock, used] = await Promise.all([
    needsWithin(JUST_NOW_MS),
    read('spend', spendToday),
    read('chat', chat),
    read('counts', counts),
    read('most used', () => mostUsed(pages.map((p) => p.href), 6)),
  ]);
  const money = spend && spend.costUsd >= 0.005 ? `$${spend.costUsd.toFixed(2)}` : null;

  return {
    needs,
    /** Beside each page in the full list, as in the menu. */
    attention: attentionOf(needs.rows),
    used: (used ?? []).flatMap((href) => pages.find((p) => p.href === href) ?? []).map(({ label, href, section }) => ({ label, href, section })),
    engines: {
      chat: talk,
      workflows: day,
      daydreams: hub && { week: hub.think.week, lastAt: hub.think.lastCycleAt?.toISOString() ?? null, checking: hub.checks.running },
      calls: spend?.calls ?? null,
      money,
    },
    /** A live figure beside its page in the full list. Absent when it would be nought. */
    notes: Object.fromEntries(
      [
        ['/admin/ops/costs', money && `${money} today`],
        ['/admin/content/blog', stock?.drafts ? `${stock.drafts} ${stock.drafts === 1 ? 'draft' : 'drafts'}` : null],
        ['/admin/content/comments', comments?.held ? `${comments.held} waiting` : null],
        ['/admin/access', asking?.length ? `${asking.length} asking` : null],
        ['/admin/ai/tools', stock?.tools ? `${stock.tools} custom` : null],
        ['/jkai/canvas', day?.schedulesOn ? `${day.schedulesOn} on a schedule` : null],
      ].filter((n): n is [string, string] => !!n[1]),
    ) as Record<string, string>,
  };
}

export type Overview = Awaited<ReturnType<typeof loadOverview>>;
