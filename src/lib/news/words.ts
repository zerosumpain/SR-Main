// The desk's figures in words. PURE, and safe for a client bundle.
import type { Mood } from './brief';
import type { Pulse } from './pulse';

export const MOOD_SAID: Record<Mood, string> = { agree: 'Mostly with it', split: 'Arguing', against: 'Mostly against', aside: 'On something else' };

/** The same in a few words, for a line with other things on it. */
export function speedShort(p: Pulse | undefined): string | null {
  const n = Math.round(p?.perHour ?? 0);
  if (!p || !n) return null;
  return `+${n} an hour${p.trend === 'rising' ? ', speeding up' : p.trend === 'cooling' ? ', slowing down' : ''}`;
}

const gained = (n: number) => (n === 1 ? 'one vote or comment' : `${n} votes and comments`);

/** "gaining 42 votes and comments an hour, and speeding up". Null for a wire that counts nothing, and for a story that has stopped. */
export function speedSaid(p: Pulse | undefined): string | null {
  if (!p || p.perHour === null) return null;
  const n = Math.round(p.perHour);
  if (!p.measured) return n ? `about ${gained(n)} an hour so far` : null;
  if (!n) return 'has stopped gaining';
  return `gaining ${gained(n)} an hour${p.trend === 'rising' ? ', and speeding up' : p.trend === 'cooling' ? ', and slowing down' : ''}`;
}
