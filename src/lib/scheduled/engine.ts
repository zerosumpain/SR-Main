import { db } from '$lib/db';
import { scheduledCallbacks } from '$lib/db/schema';
import { and, eq, lte } from 'drizzle-orm';
import { isHeld } from '$lib/brain/hold.server';
import { DEFER_GRACE_MS, fireCallback, passOver } from './executor';

const TICK_MS = 10_000;

let tickerTimer: ReturnType<typeof setInterval> | null = null;
let started = false;
/**
 * Callbacks firing now. A heartbeat turn runs through jkai core and can take
 * longer than a tick; the row is still 'pending' until it finishes, so without
 * this the next tick would fire it a second time.
 */
const inFlight = new Set<string>();

export async function startScheduledEngine(): Promise<void> {
  if (started) return;
  started = true;
  console.log('[scheduled] starting engine');
  void runTick().catch((e) => console.error('[scheduled] initial tick failed:', e));
  tickerTimer = setInterval(() => {
    void runTick().catch((e) => console.error('[scheduled] tick failed:', e));
  }, TICK_MS);
}

export function stopScheduledEngine(): void {
  if (tickerTimer) clearInterval(tickerTimer);
  tickerTimer = null;
  started = false;
  console.log('[scheduled] engine stopped');
}

/**
 * On hold, only a message he set to come back runs: a tool call and a turn of
 * jkai's own wait, and one held past its use is given up with a word to him.
 */
export async function runTick(now = new Date()): Promise<void> {
  const held = await isHeld();
  const due = await db
    .select()
    .from(scheduledCallbacks)
    .where(and(eq(scheduledCallbacks.status, 'pending'), lte(scheduledCallbacks.fireAt, now)))
    .limit(50);
  for (const row of due) {
    if (inFlight.has(row.id)) continue;
    const waits = held && row.kind !== 'reply';
    const late = now.getTime() - new Date(row.fireAt).getTime();
    if (waits && late < DEFER_GRACE_MS) continue;
    inFlight.add(row.id);
    void (waits ? passOver(row) : fireCallback(row)).then((r) => {
      console.log(`[scheduled] ${row.name} ${r.deferred ? 'deferred' : r.ok ? 'ok' : 'fail'} — ${r.summary.slice(0, 120)}`);
    }).catch((e) => console.error(`[scheduled] ${row.name} threw:`, e))
      .finally(() => inFlight.delete(row.id));
  }
}
