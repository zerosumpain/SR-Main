// src/lib/daydream/usage.server.ts
//
// Daydream's part of the ChatGPT allowance, off the site's ledger of calls
// (`agent_actions`), where every app that uses the account reports. Counts only.

import { and, eq, gte, sql } from 'drizzle-orm';
import { db } from '$lib/db';
import { agentActions } from '$lib/db/schema';
import { IS_LLM_CALL } from '$lib/costs/ledger.server';
import { partOf, weigh } from './usage';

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

/** What the calls under one tag have weighed since a moment, the web searches made inside them included. */
export async function weighedSince(tag: string, since: Date): Promise<number> {
  const sum = (col: unknown) => sql<string>`coalesce(sum(${col}), 0)`;
  const [row] = await db
    .select({ i: sum(agentActions.tokensInput), c: sum(agentActions.cacheReadTokens), o: sum(agentActions.tokensOutput) })
    .from(agentActions)
    .where(and(IS_LLM_CALL, sql`${TAG} = ${tag}`, gte(agentActions.createdAt, since)));
  return weigh({ input: Number(row?.i ?? 0), cached: Number(row?.c ?? 0), output: Number(row?.o ?? 0) });
}

/** One kind of call's part of the week, in percentage points of it. */
export async function weekShareOf(tag: string, since: Date, usedPercent: number): Promise<number> {
  const sum = (col: unknown, only: boolean) => sql<string>`coalesce(sum(${col}) ${only ? sql`FILTER (WHERE ${TAG} = ${tag})` : sql``}, 0)`;
  const [row] = await db
    .select({ i: sum(agentActions.tokensInput, true), c: sum(agentActions.cacheReadTokens, true), o: sum(agentActions.tokensOutput, true), ai: sum(agentActions.tokensInput, false), ac: sum(agentActions.cacheReadTokens, false), ao: sum(agentActions.tokensOutput, false) })
    .from(agentActions)
    .where(and(IS_LLM_CALL, eq(agentActions.provider, 'codex'), gte(agentActions.createdAt, since)));
  return row ? partOf(usedPercent, weigh({ input: Number(row.i), cached: Number(row.c), output: Number(row.o) }), weigh({ input: Number(row.ai), cached: Number(row.ac), output: Number(row.ao) })) : 0;
}
