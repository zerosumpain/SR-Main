// src/lib/daydream/pace.ts
//
// How often daydream looks at things: one setting, and what each of its three
// looks makes of it. PURE and client-safe: the slider and the worker read this.
//
// John, 2026-12-27: "speed up the frequency it performs checks significantly …
// a slider that allows me to update the frequency to from every 30 seconds to
// every day." The stock pace is the one it had, so nothing moves until he does.

/** Where the slider stops, in seconds, slowest first: further right is faster. */
export const STOPS = [86_400, 43_200, 28_800, 14_400, 7_200, 3_600, 1_800, 900, 600, 300, 120, 60, 30] as const;
export const STOCK_PACE = 1_800;
export const PACE_KEY = 'daydream.pace';
const DAY = 86_400;

/** A stored or posted value as one of the stops. Null when it is not one. */
export const readPace = (raw: unknown): number | null => STOPS.find((s) => s === raw) ?? null;

export function paceWords(seconds: number): string {
  if (seconds > DAY) return `Every ${Math.round(seconds / DAY)} days`;
  if (seconds === DAY) return 'Once a day';
  const [n, unit] = seconds < 60 ? [seconds, 'second'] : seconds < 3_600 ? [seconds / 60, 'minute'] : [seconds / 3_600, 'hour'];
  return n === 1 ? `Every ${unit}` : `Every ${n} ${unit}s`;
}

/**
 * What each look does with it, in seconds.
 *
 *  - `mail` goes at the pace itself: what is waiting, a dozen at a time.
 *  - `joined` at half of it, and never under five minutes: it reads every
 *    stream afresh to see what is new, about a minute and a half of work.
 *  - `question` at an eighth, and never under 45 minutes. It asks the same few
 *    dozen questions in turn, and at 45 minutes two in three found nothing.
 *  - `wake` is how often it tries for a quiet moment to ask that question in.
 *
 * `slowed`: an ambition is on, and the two quick looks run half as often.
 */
export function pacesFor(seconds: number, slowed = false): { mail: number; joined: number; question: number; wake: number } {
  const question = Math.min(DAY, Math.max(2_700, seconds * 8));
  const k = slowed ? AMBITION_SLOWER : 1;
  return { mail: seconds * k, joined: Math.min(DAY, Math.max(300, seconds * 2)) * k, question, wake: Math.min(2_700, Math.max(600, Math.round(question / 5))) };
}

/** While an ambition is on, mail and what goes together run this many times less often: that is what pays for the looks at it. */
export const AMBITION_SLOWER = 2;
/** A slowed look has had its turn lately. Short of the full gap, so a wake a little early is not lost. */
export const tooSoon = (lastLook: Date, at: Date, everySeconds: number): boolean => at.getTime() - lastLook.getTime() < everySeconds * 1_000 * (AMBITION_SLOWER - 0.5);

/** After he writes to jkai a look waits for a quiet moment, but not for much longer than the pace he set. */
export const patienceMs = (seconds: number): number => Math.min(50 * 60_000, seconds * 2_000);

/** A look takes about this long, and one starts only when the last is done. */
export const LOOK_SECONDS = 55;
/** The most looks a waking day has room for. `hours`: from 07:00 to 23:00. */
export const looksADay = (seconds: number, hours = 16): number => Math.max(1, Math.floor((hours * 3_600) / Math.max(seconds, LOOK_SECONDS)));
