/**
 * This site's own OpenCode Go calls, by activity, from the spend ledger.
 *
 * The usage meters cover everything on the key; this says how much of it was
 * us. Go calls have no cost in the ledger, so the value is worked out here, at
 * read time, from the tokens and OpenCode's list price. The price doubles in
 * peak hours, which is why the query splits on them.
 */
import { and, eq, gte, sql, type SQL } from 'drizzle-orm';
import { db } from '$lib/db';
import { agentActions } from '$lib/db/schema';
import { OPENCODE_GO_PEAK, opencodeGoListValue } from '$lib/constants/opencode-go';
import { activityKey } from './activities';

export interface OpencodeGoLedgerRow {
  activity: string | null;
  source: string | null;
  model: string | null;
  peak: boolean;
  calls: number;
  tokensIn: number;
  tokensOut: number;
  cacheRead: number;
  /** Real money: calls OpenCode paid for from the balance, not the plan. */
  costUsd: number;
}

export interface OpencodeGoActivity {
  key: string;
  calls: number;
  tokensIn: number;
  tokensOut: number;
  cacheRead: number;
  /** What the same tokens would cost at list price. Not a charge. */
  listValueUsd: number;
  costUsd: number;
}

const none = (key: string): OpencodeGoActivity => ({
  key, calls: 0, tokensIn: 0, tokensOut: 0, cacheRead: 0, listValueUsd: 0, costUsd: 0,
});

function add(to: OpencodeGoActivity, r: OpencodeGoLedgerRow): void {
  to.calls += r.calls;
  to.tokensIn += r.tokensIn;
  to.tokensOut += r.tokensOut;
  to.cacheRead += r.cacheRead;
  to.listValueUsd += opencodeGoListValue(r.model, r, r.peak) ?? 0;
  to.costUsd += r.costUsd;
}

export function rollUpOpencodeGo(rows: OpencodeGoLedgerRow[]): {
  total: OpencodeGoActivity;
  byActivity: OpencodeGoActivity[];
} {
  const total = none('total');
  const byKey = new Map<string, OpencodeGoActivity>();
  for (const r of rows) {
    const key = activityKey(r.activity, r.source);
    const row = byKey.get(key) ?? none(key);
    byKey.set(key, row);
    add(row, r);
    add(total, r);
  }
  return { total, byActivity: [...byKey.values()].sort((a, b) => b.listValueUsd - a.listValueUsd) };
}

/** `isOpencodeGoPeak`, for Postgres. */
const HOURS = OPENCODE_GO_PEAK.hours.flatMap(([from, to]) =>
  Array.from({ length: to - from }, (_, i) => from + i),
);
const PEAK = sql<boolean>`(extract(isodow from ${agentActions.createdAt} at time zone 'UTC') < 6
  and extract(hour from ${agentActions.createdAt} at time zone 'UTC') in (${sql.raw(HOURS.join(', '))}))`;

export async function opencodeGoLedger(since: Date | SQL) {
  const activity = sql<string | null>`${agentActions.input} ->> 'activity'`;
  const source = sql<string | null>`${agentActions.input} ->> 'source'`;
  const rows = await db
    .select({
      activity,
      source,
      model: agentActions.model,
      peak: PEAK,
      calls: sql<number>`count(*)`.mapWith(Number),
      tokensIn: sql<number>`coalesce(sum(${agentActions.tokensInput}), 0)`.mapWith(Number),
      tokensOut: sql<number>`coalesce(sum(${agentActions.tokensOutput}), 0)`.mapWith(Number),
      cacheRead: sql<number>`coalesce(sum(${agentActions.cacheReadTokens}), 0)`.mapWith(Number),
      costUsd: sql<number>`coalesce(sum(${agentActions.costUsd}), 0)`.mapWith(Number),
    })
    .from(agentActions)
    .where(
      and(
        eq(agentActions.actionType, 'llm_call'),
        eq(agentActions.provider, 'opencode-go'),
        gte(agentActions.createdAt, since),
      ),
    )
    // By position: the peak test holds no parameters today, but the grouping
    // would silently stop matching the column if it ever did.
    .groupBy(sql`1, 2, 3, 4`);
  return rollUpOpencodeGo(rows);
}
