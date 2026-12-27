// src/lib/today/standing.server.ts
//
// The reads behind `standing.ts`. OWNER ONLY: callers gate. Read-only. Any one
// read failing fails the whole section, so a short list never passes for a
// complete one (and a watch can never be listed again as a plain workflow).

import { and, desc, eq, inArray, isNull, like } from 'drizzle-orm';
import { db } from '$lib/db';
import { heartbeatActions, workflowRuns, workflowSchedules, workflows } from '$lib/db/schema';
import { inHours, LOOKS } from '$lib/daydream/schedule';
import { SETTINGS_ENABLED_KEY } from '$lib/daydream/types';
import { listMonitors } from '$lib/monitors/monitors.server';
import { getSetting } from '$lib/server/models/settings';
import { cadenceMs } from '$lib/wishlist/due';
import { listItems, listOffers } from '$lib/wishlist/store.server';
import { rankOffers } from '$lib/wishlist/sweep.server';
import type { WishItem } from '$lib/wishlist/types';
import { canvasSlug, wentWrong, workflowHref, workflowTitle } from '$lib/workflows-client/day';
import { countedWorkflows } from '$lib/workflows-client/day.server';
import { buyFound, STANDING_HREF, toStanding, watchFound, type Standing, type StandingItem } from './standing';

async function wish(item: WishItem, now: Date): Promise<StandingItem> {
  const offers = rankOffers(await listOffers(item.id));
  // A check that stopped at its date is not coming back.
  const over = !!item.deadline && now.toISOString().slice(0, 10) > item.deadline;
  // A hunt reads many places: one of them failing is not the look failing.
  const failed = !!item.lastError && (item.kind === 'track' || !offers.length);
  return {
    id: item.id,
    kind: 'buy',
    title: item.title,
    state: over ? 'paused' : failed ? 'failed' : 'on',
    nextAt: !over && item.lastCheckedAt ? new Date(Date.parse(item.lastCheckedAt) + cadenceMs(item, now)).toISOString() : null,
    lastAt: item.lastCheckedAt,
    found: buyFound(item.kind, offers),
    href: `${STANDING_HREF}#${item.id}`,
  };
}

async function wishes(now: Date): Promise<StandingItem[]> {
  const watching = (await listItems('owner')).filter((i) => i.status === 'watching');
  return Promise.all(watching.map((i) => wish(i, now)));
}

/** The watches, and the workflows that are theirs. */
async function watches(now: Date): Promise<{ items: StandingItem[]; workflowIds: Set<string> }> {
  const monitors = await listMonitors({ readOnly: true });
  const items = monitors.map((m): StandingItem => {
    // A lapsed snooze is on again, whether or not the page has said so yet.
    const lapsed = !!m.snoozeUntil && Date.parse(m.snoozeUntil) <= now.getTime();
    const on = m.enabled || lapsed;
    return {
      id: m.workflowId,
      kind: 'watch',
      title: m.description.replace(/^./, (c) => c.toUpperCase()),
      state: !on ? 'paused' : m.lastStatus === 'failed' ? 'failed' : 'on',
      nextAt: m.enabled ? m.nextRunAt : null,
      lastAt: m.lastRunAt,
      found: watchFound(m.hits[0], now),
      href: `${STANDING_HREF}#${m.workflowId}`,
    };
  });
  return { items, workflowIds: new Set(monitors.map((m) => m.workflowId)) };
}

const earliest = (dates: (Date | null)[]) => dates.reduce<Date | null>((a, b) => (b && (!a || b < a) ? b : a), null);
const latest = (dates: (Date | null)[]) => dates.reduce<Date | null>((a, b) => (b && (!a || b > a) ? b : a), null);

/** His canvas workflows with a schedule that is on, once each however many schedules. */
async function scheduled(): Promise<StandingItem[]> {
  const rows = await db
    .select({ id: workflows.id, name: workflows.name, description: workflows.description, next: workflowSchedules.nextRunAt, last: workflowSchedules.lastRunAt })
    .from(workflowSchedules)
    .innerJoin(workflows, eq(workflows.id, workflowSchedules.workflowId))
    .where(and(countedWorkflows(), like(workflows.name, 'canvas:%'), eq(workflowSchedules.enabled, true)));
  if (!rows.length) return [];
  const ids = [...new Set(rows.map((r) => r.id))];
  const runs = await db
    .selectDistinctOn([workflowRuns.workflowId], { workflowId: workflowRuns.workflowId, status: workflowRuns.status })
    .from(workflowRuns)
    .where(and(inArray(workflowRuns.workflowId, ids), eq(workflowRuns.mode, 'live'), isNull(workflowRuns.parentRunId)))
    .orderBy(workflowRuns.workflowId, desc(workflowRuns.startedAt));
  return ids.map((id) => {
    const mine = rows.filter((r) => r.id === id);
    const last = runs.find((r) => r.workflowId === id);
    return {
      id,
      kind: 'workflow',
      title: workflowTitle(mine[0].name, mine[0].description),
      state: last && wentWrong({ lastStatus: last.status, running: false }) ? 'failed' : 'on',
      nextAt: earliest(mine.map((r) => r.next))?.toISOString() ?? null,
      lastAt: latest(mine.map((r) => r.last))?.toISOString() ?? null,
      found: null,
      href: workflowHref(canvasSlug(mine[0].name)),
    };
  });
}

/** Daydream's own looks, as one line with the next one's time. */
async function looks(now: Date): Promise<StandingItem[]> {
  const [rows, enabled] = await Promise.all([
    db.select().from(heartbeatActions).where(inArray(heartbeatActions.name, LOOKS.map((l) => l.name as string))),
    getSetting<boolean>(SETTINGS_ENABLED_KEY),
  ]);
  if (!rows.length) return [];
  const on = enabled === false ? [] : rows.filter((r) => r.status === 'active');
  return [
    {
      id: 'daydream-looks',
      kind: 'look',
      title: 'Daydreams looking for things to tell you',
      state: on.length ? 'on' : 'paused',
      nextAt: earliest(on.map((r) => (r.nextRunAt ? inHours(r, r.nextRunAt) : null)))?.toISOString() ?? null,
      lastAt: latest(rows.map((r) => r.lastRunAt))?.toISOString() ?? null,
      found: null,
      href: '/jkai/daydreams/schedule',
    },
  ];
}

export async function loadStanding(now = new Date()): Promise<Standing> {
  const [buy, watching, flows, look] = await Promise.all([wishes(now), watches(now), scheduled(), looks(now)]);
  return toStanding([...buy, ...watching.items, ...flows.filter((f) => !watching.workflowIds.has(f.id)), ...look]);
}
