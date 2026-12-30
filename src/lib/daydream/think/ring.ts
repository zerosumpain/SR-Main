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

import { datesIn } from './shelf';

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

// ── With an ambition on ──
//
// John, 2026-12-30: it speaks up at once only when waiting until Sunday's
// round-up would cost him something. Code decides it from what the note carries.
// Moving an ambition is not by itself a reason.

/** Money going that should not be. */
const LOSING = /\b(twice|double[- ]?(charged|paid|payment|billing)|duplicated? (charge|payment)|overcharg\w*|(went|gone) up|still (being )?(charged|paying|billed)|unrecognised|unauthorised)\b/i;
/** Something wrong now that gets worse, or a matter of safety. */
const HARM =
  /\b(leak(s|ed|ing)?|flood(ed|ing)?|smoke|carbon monoxide|frozen|freezing|unlocked|left open|intruder|break[- ]?in|hacked|breach(ed)?|compromised|fraud\w*|overheat\w*|stopped (working|charging)|is failing|are failing|(?<!batter(y|ies) (is |are )?)running out)\b/i;
/** It says that something runs out, and not only that a day is coming. */
const ENDS = /\b(deadline|expir(y|es?|ing)|ends?|ending|closes?|closing|due|last (day|chance|date)|(runs?|running) out|renews?|until|no later than)\b/i;
/** Kinds of joined stake a date can be about. */
const DATED_STAKES = ['money', 'time', 'plans', 'risk', 'health'];

export interface Waiting {
  today: string;
  /** The day of the next round-up (`act/loops.ts`). */
  roundUp: string;
  title: string;
  body: string;
  outcome: string;
  subject: string | null;
  /** The last day the note itself gives. */
  until: string | null;
  /** A day code read from what it rests on: a deadline in the mail, the day a join turns on. */
  by: string | null;
  /** A join's stake. */
  stake: string | null;
  /** The second look found it right and worth telling. */
  stands: boolean;
  /** About where he is standing. */
  here: boolean;
}

/** Something a look found outside that runs out before the round-up, by the day it gives. */
export const runsOutFirst = (text: string, today: string, roundUp: string): boolean => ENDS.test(text) && datesIn(text, today).some((d) => d >= today && d <= roundUp);

export type Urgency = 'here' | 'date' | 'money' | 'harm';

/** Why it cannot wait for Sunday, or null: it can. */
export function cannotWait(n: Waiting): Urgency | null {
  if (n.here) return 'here';
  // Code read this one, so today counts.
  if (n.by && n.by <= n.roundUp) return 'date';
  const money = n.outcome === 'money_analysis' || !!n.subject?.startsWith('merchant:') || n.stake === 'money';
  const dated = money || RING_SUBJECTS.some((p) => n.subject?.startsWith(p)) || (!!n.stake && DATED_STAKES.includes(n.stake));
  // The note's own date has to be after the day it was written, as for a sound (above).
  if (dated && n.until && n.until > n.today && n.until <= n.roundUp) return 'date';
  if (!n.stands) return null;
  const words = `${n.title}\n${n.body}`;
  // Anything else with a day, today included, when it says that something runs out on it.
  if (n.until && n.until >= n.today && n.until <= n.roundUp && ENDS.test(words)) return 'date';
  if (money && LOSING.test(words)) return 'money';
  return n.stake === 'risk' || HARM.test(words) ? 'harm' : null;
}
