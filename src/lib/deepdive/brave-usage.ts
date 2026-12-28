/**
 * How many Brave searches have been made this month, from the shared ledger.
 *
 * Brave's plan is metered with no monthly cap, so its headers cannot say how
 * much of the included credit is left. Every process that searches writes a
 * `brave_call` row, so counting them gives the figure all of them share.
 * Memoised for a minute, refreshed in the background, and never throws.
 */
import { sql } from 'drizzle-orm';
import { db } from '$lib/db';
import { BRAVE_ACTION } from './tavily-ledger';

const CACHE_MS = 60_000;
let cached: { at: number; month: string; value: number } | null = null;
let reading = false;

const monthOf = (now: number) => new Date(now).toISOString().slice(0, 7);

/** The last count, or null when there is none for this month yet. */
export function cachedBraveSearches(now = Date.now()): number | null {
  return cached && cached.month === monthOf(now) ? cached.value : null;
}

export async function refreshBraveSearches(now = Date.now()): Promise<void> {
  if (reading || (cached && cached.month === monthOf(now) && now - cached.at < CACHE_MS)) return;
  reading = true;
  try {
    const res = await db.execute(sql`
      SELECT count(*)::int AS n FROM agent_actions
      WHERE action_type = ${BRAVE_ACTION} AND status = 'completed' AND created_at >= ${`${monthOf(now)}-01T00:00:00Z`}::timestamptz`);
    cached = { at: now, month: monthOf(now), value: Number((res.rows[0] as { n?: unknown } | undefined)?.n) || 0 };
  } catch {
    // No database here, or it is down: the balancer goes by what it last knew.
  } finally {
    reading = false;
  }
}

/** Test seam. */
export function setBraveSearches(value: number | null, now = Date.now()): void {
  cached = value === null ? null : { at: now, month: monthOf(now), value };
}
