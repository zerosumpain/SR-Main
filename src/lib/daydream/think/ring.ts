// src/lib/daydream/think/ring.ts
//
// Which daydream notes may make a sound. PURE.
//
// Owner, 2026-12-23: ideas never ring; only a reminder, or money or a deadline
// inside 48 hours. "Inside 48 hours" cannot be read off `until` alone: of 217
// notes in 45 days, 75 carried a date that close, and nearly all were the model
// writing today's date on "take a walk" or "clear an expired task". So the date
// must be AFTER the day the note was written, and the note must be about money,
// a sender or an event. On the same 45 days that leaves two, both real.

const RING_SUBJECTS = ['merchant:', 'event:', 'sender:'];

export interface RingInput {
  outcome: string;
  /** The note's subject key (`subjects.ts`), or null. */
  subject: string | null;
  /** The last day it is worth acting on, YYYY-MM-DD, or null. */
  until: string | null;
  /** The London day it was written. */
  written: string;
  today: string;
}

const dayNumber = (day: string): number => Math.round(Date.parse(`${day}T12:00:00Z`) / 86_400_000);

export function ringsForDeadline(n: RingInput): boolean {
  if (!n.until || n.until <= n.written) return false;
  const left = dayNumber(n.until) - dayNumber(n.today);
  if (!(left >= 0 && left <= 2)) return false;
  if (n.outcome === 'build') return false;
  return n.outcome === 'money_analysis' || RING_SUBJECTS.some((p) => n.subject?.startsWith(p));
}

/** What a raise carries so the push dispatcher lets it ring (`push-dispatch.ts`). */
export const RING_DEADLINE = { ring: 'deadline' } as const;
/** Something of his to use where he is standing (`../here/here.ts`). It is no use quiet, or later. */
export const RING_HERE = { ring: 'here' } as const;
