/**
 * What is left of the OpenCode Go allowance, in the words the pages use.
 *
 * Pure and client-safe, so the header, the models page and the costs page all
 * describe the same reading the same way. The reading itself comes from
 * `$lib/server/models/opencode-go-usage`.
 */
import { isOpencodeGoModelId } from '$lib/constants/opencode-go';
import {
  codexMeters,
  formatResetIn,
  type CodexMeter,
  type CodexUsageView,
} from '$lib/llm/usage-meter';

export type OpencodeGoWindowId = 'rolling' | 'weekly' | 'monthly';

export interface OpencodeGoWindow {
  id: OpencodeGoWindowId;
  /** How much of the window is gone, 0 to 100. */
  usedPercent: number;
  /** Epoch ms at which it starts again, or null when not reported. */
  resetAt: number | null;
  /** OpenCode is refusing calls on this window now. */
  limitReached: boolean;
}

/** As it crosses the load boundary. Holds nothing about the key. */
export interface OpencodeGoUsageView {
  windows: OpencodeGoWindow[];
  /** Epoch ms of the reading, which may be older than the page. */
  fetchedAt: number;
}

export const OPENCODE_GO_WINDOW_LABEL: Record<OpencodeGoWindowId, string> = {
  rolling: '5 hours',
  weekly: 'Week',
  monthly: 'Month',
};

const SHORT_LABEL: Record<OpencodeGoWindowId, string> = {
  rolling: '5H',
  weekly: 'WEEKLY',
  monthly: 'MONTHLY',
};

/** `null` while the reading is fresh, else `4 min ago`. */
export function readingAge(fetchedAt: number, now: number): string | null {
  const minutes = Math.floor((now - fetchedAt) / 60_000);
  if (minutes < 2) return null;
  return minutes < 120 ? `${minutes} min ago` : `${Math.round(minutes / 60)} hours ago`;
}

/**
 * Every window as a header meter, the one nearest its limit first. Empty when
 * the model answering is not a Go one, or there is no reading.
 */
export function opencodeGoMeters(
  usage: OpencodeGoUsageView | null | undefined,
  modelId: string | null | undefined,
  now: number,
): CodexMeter[] {
  if (!isOpencodeGoModelId(modelId) || !usage || usage.windows.length === 0) return [];

  const parts = usage.windows.map((w) => {
    const reset = formatResetIn(w.resetAt, now);
    return `${SHORT_LABEL[w.id]}: ${Math.round(w.usedPercent)}% used${reset ? ` · resets in ${reset}` : ''}`;
  });
  const age = readingAge(usage.fetchedAt, now);
  const title = ['OpenCode Go, everything on the key', ...parts, ...(age ? [`as of ${age}`] : [])].join(' · ');

  return [...usage.windows]
    .sort((a, b) => Number(b.limitReached) - Number(a.limitReached) || b.usedPercent - a.usedPercent)
    .map((w) => ({
      usedPercent: w.usedPercent,
      remainingPercent: Math.max(0, Math.min(100, 100 - w.usedPercent)),
      windowLabel: SHORT_LABEL[w.id],
      resetIn: formatResetIn(w.resetAt, now),
      limitReached: w.limitReached,
      title,
    }));
}

/** The one meter the /jkai header shows, whichever subscription is answering. */
export function subscriptionMeter(
  readings: { codex?: CodexUsageView | null; opencodeGo?: OpencodeGoUsageView | null },
  modelId: string | null | undefined,
  now: number,
): CodexMeter | null {
  return (
    opencodeGoMeters(readings.opencodeGo, modelId, now)[0] ??
    codexMeters(readings.codex, modelId, now)[0] ??
    null
  );
}
