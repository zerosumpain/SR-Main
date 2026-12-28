// src/lib/builds/loop-health.ts (moved from $lib/daydream with the improvement room, 2026-09-26)
//
// Is the loop closing?
//
// The self-improvement engine and daydreaming are one engine now, and the whole
// case for merging them rested on a single number nothing displayed: **33 tools
// shipped in the fortnight to 2026-08-30, and not one ever called.** The engine
// mined a question for an unmet need, authored a tool, auto-enabled it and then
// waited for a chat turn that never came.
//
// Two dashboards showed a great deal about that engine — runs, phases, budget,
// generated code — and neither showed whether any of it was ever used. This is
// the scoreboard for the merge: what was built, whether it is being called,
// and what is driving the next build.
//
// Every figure is a count of rows. Nothing here is inferred, and where a number
// cannot be established it is null rather than zero — "no tools have been
// called" and "we could not tell" are different answers and only one of them is
// a reason to go and look.

import { sql } from 'drizzle-orm';
import { db } from '$lib/db';
import { customTools } from '$lib/db/schema';
import { errMsg } from '$lib/daydream/types';

export interface LoopHealth {
  tools: {
    total: number;
    enabled: number;
    /** Ever called, all time. */
    everCalled: number;
    /** Shipped inside the window below. */
    shippedRecently: number;
    /** Of those, how many have been called. THE number. */
    shippedRecentlyCalled: number;
    windowDays: number;
  };
  /** Null when the query failed, so the page can say so rather than show zeros. */
  error: string | null;
}

const WINDOW_DAYS = 14;

export async function loadLoopHealth(): Promise<LoopHealth> {
  const empty: LoopHealth = {
    tools: {
      total: 0,
      enabled: 0,
      everCalled: 0,
      shippedRecently: 0,
      shippedRecentlyCalled: 0,
      windowDays: WINDOW_DAYS,
    },
    error: null,
  };

  try {
    const [tools] = await db
      .select({
        total: sql<number>`count(*)::int`,
        enabled: sql<number>`count(*) filter (where ${customTools.enabled})::int`,
        everCalled: sql<number>`count(*) filter (where coalesce(${customTools.runCount}, 0) > 0)::int`,
        shippedRecently: sql<number>`count(*) filter (where ${customTools.createdAt} > now() - interval '${sql.raw(String(WINDOW_DAYS))} days')::int`,
        shippedRecentlyCalled: sql<number>`count(*) filter (where ${customTools.createdAt} > now() - interval '${sql.raw(String(WINDOW_DAYS))} days' and coalesce(${customTools.runCount}, 0) > 0)::int`,
      })
      .from(customTools);

    return {
      tools: {
        total: Number(tools?.total ?? 0),
        enabled: Number(tools?.enabled ?? 0),
        everCalled: Number(tools?.everCalled ?? 0),
        shippedRecently: Number(tools?.shippedRecently ?? 0),
        shippedRecentlyCalled: Number(tools?.shippedRecentlyCalled ?? 0),
        windowDays: WINDOW_DAYS,
      },
      error: null,
    };
  } catch (err) {
    console.error('[daydream] loop health failed:', errMsg(err));
    return { ...empty, error: errMsg(err) };
  }
}

/**
 * The one-line verdict: of what was built lately, how much has been called.
 * Every line carries the count, so one tool called once reads as just that.
 */
export function loopVerdict(h: LoopHealth): { state: 'closed' | 'opening' | 'open' | 'unknown'; line: string } {
  if (h.error) return { state: 'unknown', line: 'Could not read the loop’s state.' };
  const { shippedRecently, shippedRecentlyCalled, windowDays } = h.tools;
  if (shippedRecently === 0) return { state: 'unknown', line: `Nothing built in ${windowDays} days.` };
  if (shippedRecentlyCalled === shippedRecently) {
    return { state: 'closed', line: `Every tool built in ${windowDays} days has been called (${shippedRecently}).` };
  }
  if (shippedRecentlyCalled > 0) {
    return { state: 'opening', line: `${shippedRecentlyCalled} of the ${shippedRecently} tools built in ${windowDays} days have been called.` };
  }
  return {
    state: 'open',
    line: `${shippedRecently} ${shippedRecently === 1 ? 'tool' : 'tools'} built in ${windowDays} days, and none has been called.`,
  };
}
