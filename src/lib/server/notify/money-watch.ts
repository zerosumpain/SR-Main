/**
 * Money worth hearing about: SR-Spend works out what, and this tells the owner.
 *
 * The app holds the ledger and does the sums, so it also decides what is worth
 * an interruption, when (never at night, a round-up on Sunday) and whether it
 * has been said before. It cannot tell anybody anything. This asks it every
 * half hour, raises what comes back, and only then says "told".
 *
 * That order is the point. If the process stops between the two, the alert is
 * offered again and the ledger's own dedupe key drops the repeat, so a restart
 * can neither lose one nor send it twice.
 *
 * Nothing here reads the bank: SR-Spend answers from what it already holds, and
 * the bank's four unattended reads a day stay with its own timer.
 */

import { postToExtracted } from '$lib/server/extracted-app';
import { notifyOwner } from './index';

const PATH = '/projects/spend/api/alerts';
const EVERY_MS = 30 * 60 * 1000;
/** The same alert is not raised twice inside this, whatever SR-Spend remembers. */
const AGAIN_S = 24 * 60 * 60;
/** A fault in the sums must not become a page of pushes. */
const MOST = 4;

interface Due { id: string; title: string; body: string; path: string }

let interval: ReturnType<typeof setInterval> | undefined;
let startTimeout: ReturnType<typeof setTimeout> | undefined;
let running = false;

export function startMoneyWatch(): void {
  if (running) return;
  // As for health: with no token the lane is closed, and on a development box
  // it always is, so don't fail into the log every half hour.
  if (!process.env.SPEND_SERVICE_TOKEN) {
    console.log('[money-watch] SPEND_SERVICE_TOKEN is not set — not watching');
    return;
  }
  running = true;
  startTimeout = setTimeout(() => {
    startTimeout = undefined;
    void tick();
    interval = setInterval(() => void tick(), EVERY_MS);
  }, 90_000);
}

export function stopMoneyWatch(): void {
  if (startTimeout) clearTimeout(startTimeout);
  startTimeout = undefined;
  if (interval) clearInterval(interval);
  interval = undefined;
  running = false;
}

/** What came back, kept only where it has the shape and stays on the app's own pages. */
export function readDue(v: unknown): Due[] {
  const list = (v as { alerts?: unknown } | null)?.alerts;
  if (!Array.isArray(list)) return [];
  return list.flatMap((x): Due[] => {
    const a = (x ?? {}) as Record<string, unknown>;
    if (typeof a.id !== 'string' || !a.id || typeof a.title !== 'string' || !a.title || typeof a.body !== 'string') return [];
    const path = typeof a.path === 'string' && /^\/projects\/spend(?:[/?#]|$)/.test(a.path) ? a.path : '/projects/spend/alerts';
    return [{ id: a.id, title: a.title, body: a.body, path }];
  });
}

/** One look. Exported so a test can run it without a timer. */
export async function tick(post: typeof postToExtracted = postToExtracted): Promise<{ raised: number }> {
  try {
    const due = readDue(await post('spend', PATH, { op: 'due' }, { timeoutMs: 15_000 })).slice(0, MOST);
    const told: string[] = [];
    let raised = 0;
    for (const a of due) {
      const r = await notifyOwner({
        category: 'money',
        title: a.title,
        body: a.body,
        url: a.path,
        // SR-Spend sends only what passed its own bar. Anything lower is dropped
        // for somebody on the quiet setting, which is where everybody starts.
        severity: 'alert',
        dedupeKey: `money:${a.id}`,
        minIntervalSeconds: AGAIN_S,
      });
      if (r.raised) raised += 1;
      // A duplicate was told on an earlier look. An error was not told at all.
      if (r.raised || r.reason === 'duplicate') told.push(a.id);
    }
    if (told.length) await post('spend', PATH, { op: 'told', ids: told }, { timeoutMs: 15_000 });
    return { raised };
  } catch (error) {
    console.error('[money-watch] look failed', error instanceof Error ? error.message : error);
    return { raised: 0 };
  }
}
