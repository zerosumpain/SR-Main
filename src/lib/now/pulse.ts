/**
 * The heart rate as a page may state it. `fresh` is a real reading from the last
 * six hours; `stale` is a real one that is older; `none` covers both "no reading
 * has ever arrived" and "the page has not been told yet".
 */
import { isStale, roundPulse, type VitalsState } from '$lib/vitals/state';

export type Pulse =
  | { state: 'fresh'; bpm: number; at: string }
  | { state: 'stale'; at: string }
  | { state: 'none' };

/**
 * Reads the pulse off the vitals feed's TARGET state (never the eased one,
 * which counts up from a placeholder 60). Only the heart-rate reading's own
 * time counts, and the feed sends it only while the reading is fresh.
 */
export function readPulse(r: Pick<VitalsState, 'pulse' | 'pulseAt'> | null | undefined, now: number): Pulse {
  const at = r?.pulseAt;
  const t = at ? Date.parse(at) : NaN;
  if (!at || !Number.isFinite(t)) return { state: 'none' };
  if (isStale((now - t) / 1000)) return { state: 'stale', at };
  if (!(r.pulse > 0)) return { state: 'none' };
  return { state: 'fresh', bpm: roundPulse(r.pulse), at };
}
