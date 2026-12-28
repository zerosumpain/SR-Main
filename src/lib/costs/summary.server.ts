// What the models have cost over a window, small enough to say. The Costs page
// (/admin/ops/costs) has the rest; both read the same ledger, and both group
// it by `activityKey`, so an answer in chat and the page agree.
import { and, gte, isNotNull, sql } from 'drizzle-orm';
import { db } from '$lib/db';
import { agentActions } from '$lib/db/schema';
import { activityKey, activityLabel, allActivities } from './activities';
import { DAY_START, IS_LLM_CALL } from './ledger.server';

const COST = sql<string>`coalesce(sum(${agentActions.costUsd}), 0)`;
const CALLS = sql<number>`count(*)::int`;
const UNPRICED = sql<number>`count(*) filter (where ${agentActions.costUsd} is null)::int`;
const ACTIVITY = sql<string | null>`${agentActions.input} ->> 'activity'`;
const SOURCE = sql<string | null>`${agentActions.input} ->> 'source'`;
const DAY = sql<string>`to_char(date_trunc('day', ${agentActions.createdAt}), 'YYYY-MM-DD')`;

const usd = (v: unknown) => Math.round((Number(v) || 0) * 10_000) / 10_000;

export interface CostSummary {
  days: number;
  totalUsd: number;
  calls: number;
  /** Calls recorded with no price: subscription models, mostly. Not in the total. */
  unpricedCalls: number;
  byWork: Array<{ work: string; usd: number; calls: number }>;
  byModel: Array<{ model: string; usd: number; calls: number }>;
  byDay: Array<{ day: string; usd: number; calls: number }>;
}

/** `days` 1 is today so far; anything else is that many days back from now. */
export async function costSummary(days: number, top = 12): Promise<CostSummary> {
  const window = and(IS_LLM_CALL, gte(agentActions.createdAt, days === 1 ? DAY_START : new Date(Date.now() - days * 86_400_000)));
  const [[total], work, models, perDay] = await Promise.all([
    db.select({ cost: COST, calls: CALLS, unpriced: UNPRICED }).from(agentActions).where(window),
    db.select({ activity: ACTIVITY, source: SOURCE, cost: COST, calls: CALLS }).from(agentActions).where(window).groupBy(ACTIVITY, SOURCE),
    db.select({ model: agentActions.model, cost: COST, calls: CALLS }).from(agentActions).where(and(window, isNotNull(agentActions.model))).groupBy(agentActions.model).orderBy(sql`coalesce(sum(${agentActions.costUsd}), 0) desc`).limit(top),
    db.select({ day: DAY, cost: COST, calls: CALLS }).from(agentActions).where(window).groupBy(sql`date_trunc('day', ${agentActions.createdAt})`).orderBy(sql`date_trunc('day', ${agentActions.createdAt})`),
  ]);
  const index = new Map(allActivities().map((a) => [a.key, a]));
  const byWork = new Map<string, { usd: number; calls: number }>();
  for (const r of work) {
    const label = activityLabel(activityKey(r.activity, r.source), index);
    const at = byWork.get(label) ?? { usd: 0, calls: 0 };
    byWork.set(label, { usd: at.usd + (Number(r.cost) || 0), calls: at.calls + r.calls });
  }
  return {
    days,
    totalUsd: usd(total?.cost),
    calls: total?.calls ?? 0,
    unpricedCalls: total?.unpriced ?? 0,
    byWork: [...byWork].map(([w, v]) => ({ work: w, usd: usd(v.usd), calls: v.calls })).sort((a, b) => b.usd - a.usd || b.calls - a.calls).slice(0, top),
    byModel: models.map((m) => ({ model: m.model ?? '', usd: usd(m.cost), calls: m.calls })),
    byDay: perDay.map((d) => ({ day: d.day, usd: usd(d.cost), calls: d.calls })),
  };
}
