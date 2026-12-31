// What jkai's view (`$lib/brain/view.server`) says about the rest of the site:
// how much is on the one list, and how much of the week's allowance is left.
// Both can be slow to get, and the view must answer in a moment.
import type { Outside } from '$lib/brain/view.server';
import { pickWindows } from '$lib/daydream/budget';
import { getCodexUsage } from '$lib/server/models/codex-usage';
import { loadWaiting } from './waiting.server';

const WAIT_MS = 200;
const FRESH_MS = 60_000;

/**
 * What was read in the last minute, or else what comes back within a moment, or
 * else what was known before.
 */
export function quick<T>(load: () => Promise<T>, waitMs = WAIT_MS, freshMs = FRESH_MS): () => Promise<T | null> {
  let kept: { at: number; value: T } | null = null;
  let asking: Promise<T> | null = null;
  return async () => {
    if (kept && Date.now() - kept.at < freshMs) return kept.value;
    asking ??= load()
      .then((value) => {
        kept = { at: Date.now(), value };
        return value;
      })
      .finally(() => (asking = null));
    let timer: ReturnType<typeof setTimeout> | undefined;
    const late = new Promise<null>((r) => (timer = setTimeout(() => r(null), waitMs)));
    const value = await Promise.race([asking.catch(() => null), late]);
    clearTimeout(timer);
    return value ?? kept?.value ?? null;
  };
}

export const outside: Outside = {
  // Null when it cannot be told, never a hopeful nought.
  needs: quick(async () => {
    const list = await loadWaiting({ held: true });
    return list.count === 0 && list.missing.length ? null : list.count;
  }),
  left: quick(async () => {
    const usage = await getCodexUsage();
    const week = usage ? pickWindows(usage.windows).weekly : null;
    return week ? Math.max(0, Math.min(100, Math.round(100 - week.usedPercent))) : null;
  }),
};
