// src/lib/daydream/usage.server.ts
//
// Daydream's part of the ChatGPT allowance, off the site's ledger of calls
// (`agent_actions`), where every app that uses the account reports. Counts only.

import { and, eq, gte, sql } from 'drizzle-orm';
import { db } from '$lib/db';
import { agentActions } from '$lib/db/schema';
import { IS_LLM_CALL } from '$lib/costs/ledger.server';
import { weigh } from './usage';

/** Whose call it was. The two overnight jobs have money limits of their own and are not counted here (`SPENDING_ACTIONS`). */
const TAG = sql`${agentActions.input}->>'activity'`;
const OURS = sql`(${TAG} = 'notebook-review' OR ${TAG} = 'daydream' OR (${TAG} LIKE 'daydream-%' AND ${TAG} NOT IN ('daydream-improve', 'daydream-doctor')))`;

export interface Weights {
  /** Daydream's calls since each moment, weighed. */
  ours: number[];
  /** Everything on the account that reports here. */
  all: number[];
}

/** Since each of these moments, in the order given. */
export async function weightsSince(moments: readonly Date[]): Promise<Weights> {
  const first = new Date(Math.min(...moments.map((m) => m.getTime())));
  const sum = (col: unknown, since: Date, ours: boolean) =>
    sql<string>`coalesce(sum(${col}) FILTER (WHERE ${agentActions.createdAt} >= ${since.toISOString()}::timestamptz ${ours ? sql`AND ${OURS}` : sql``}), 0)`;
  const cols = Object.fromEntries(moments.flatMap((m, i) => [true, false].flatMap((ours) => {
    const k = `${ours ? 'o' : 'a'}${i}`;
    return [[`${k}i`, sum(agentActions.tokensInput, m, ours)], [`${k}c`, sum(agentActions.cacheReadTokens, m, ours)], [`${k}t`, sum(agentActions.tokensOutput, m, ours)]] as const;
  })));
  const [row] = await db.select(cols).from(agentActions).where(and(IS_LLM_CALL, eq(agentActions.provider, 'codex'), gte(agentActions.createdAt, first)));
  const read = (k: string) => weigh({ input: Number(row?.[`${k}i`] ?? 0), cached: Number(row?.[`${k}c`] ?? 0), output: Number(row?.[`${k}t`] ?? 0) });
  return { ours: moments.map((_, i) => read(`o${i}`)), all: moments.map((_, i) => read(`a${i}`)) };
}
