// src/lib/daydream/joined/answers.ts
//
// What a new thing asks, and what he already has that answers it. PURE.
//
// The rest of `joined/` starts from what two things happen to share. This starts
// from the new one. An insurance renewal asks "is what you own still covered?", so
// it goes looking for what he bought since the last one, though the two emails
// have not a word in common. Any two streams will do, email and email included.

import { daysOn } from './clash';
import type { Trace } from './traces';

export interface Answer {
  asks: Trace;
  answers: Trace;
  why: string;
}

const DAY = 86_400_000;
const daysFrom = (a: string, b: string) => Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / DAY);
const money = (t: Trace) => Math.max(0, ...t.amounts.filter((a) => a.role === 'moves').map((a) => Math.abs(a.minor)));
const has = (t: Trace, ...cs: NonNullable<Trace['contexts']>) => cs.some((c) => t.contexts?.includes(c));

/** New enough to be asking. */
const ASKS_DAYS = 45;
const YEAR = 400;
/** A thing worth naming on a policy. */
const BIG = 50_000;
const ANSWERS_EACH = 2;

const INSURANCE = /\b(insur\w+|cover|policy)\b/i;
const HOUSE = /\b(home|house|buildings|contents|household)\b/i;
/** Bought, and gone by the end of the week. */
const NOT_KEPT = /\b(airbnb|hotel|flight|airline|train|rail|pizza|burger|restaurant|takeaway|ticket|holiday|cabin|subscription|donation|course|tuition|nights?)\b/i;
const BOUGHT = new Set(['receipt', 'delivery']);

interface Question {
  is: (t: Trace, today: string) => boolean;
  /** How well `x` answers, 0 for not at all; and what to say of it. */
  answer: (t: Trace, x: Trace) => { score: number; why: string } | null;
}

const sharedSubject = (a: Trace, b: Trace, kinds: RegExp) => a.subjects?.find((s) => kinds.test(s) && b.subjects?.includes(s));
const subjectName = (s: string) => s.slice(s.indexOf(':') + 1);
const isRenewal = (t: Trace) => t.category === 'renewal' || /\brenew(?:s|al|ing)?\b/i.test(t.title);

const QUESTIONS: Question[] = [
  {
    // Is what you own still covered?
    is: (t) => isRenewal(t) && INSURANCE.test(t.text) && HOUSE.test(t.text) && !has(t, 'pets') && !/\b(car|motor|vehicle|pet|travel) insurance\b/i.test(t.text),
    answer: (t, x) => {
      const paid = money(x);
      if (!BOUGHT.has(x.category ?? '') || paid < BIG || x.day > t.day || daysFrom(x.day, t.day) > YEAR || NOT_KEPT.test(`${x.title} ${x.text}`)) return null;
      return { score: paid, why: `“${t.title}” renews cover for the house, and “${x.title}” was bought since it last did` };
    },
  },
  {
    // What did it cost last time?
    is: isRenewal,
    answer: (t, x) => {
      const ago = daysFrom(x.day, t.day);
      if (!isRenewal(x) || ago < 200 || ago > YEAR || !x.names.some((n) => t.names.includes(n))) return null;
      return { score: 1, why: `“${x.title}” is the same renewal a year before, on ${x.day}` };
    },
  },
  {
    // What has happened to the car, the dog or the bike since?
    is: (t) => (isRenewal(t) || t.category === 'appointment' || t.category === 'bill') && !!t.subjects?.some((s) => /^(vehicle|pet):/.test(s)),
    answer: (t, x) => {
      const s = sharedSubject(t, x, /^(vehicle|pet):/);
      const ago = daysFrom(x.day, t.day);
      return s && ago >= 0 && ago <= YEAR ? { score: money(x) + 1, why: `both are about ${subjectName(s)}` } : null;
    },
  },
  {
    // What do you still need for it?
    is: (t, today) => daysOn(t).some((d) => d >= today) && (t.stream === 'trip' || t.standing === 'booked' || t.standing === 'away') && !!t.subjects?.some((s) => /^(trip|event):/.test(s)),
    answer: (t, x) => {
      const s = sharedSubject(t, x, /^(trip|event):/);
      return s && x.asks ? { score: 2, why: `“${x.title}” asks for something to do with ${subjectName(s)}` } : null;
    },
  },
];

/** `today` decides what is new. Something read only as background never asks. */
export function answersIn(traces: readonly Trace[], today: string): Answer[] {
  const out = new Map<string, Answer>();
  const asking = traces.filter((t) => !t.background && (daysFrom(t.day, today) <= ASKS_DAYS || t.dates.some((d) => d >= today)));
  for (const q of QUESTIONS) {
    for (const t of asking.filter((x) => q.is(x, today))) {
      const found = traces.flatMap((x) => {
        const a = x.ref === t.ref ? null : q.answer(t, x);
        return a && a.score > 0 ? [{ x, ...a }] : [];
      }).sort((a, b) => b.score - a.score || b.x.day.localeCompare(a.x.day));
      // One purchase writes four emails: the first of each matter speaks for it.
      const seen = new Set<string>();
      for (const { x, why } of found) {
        // The shop, the courier and the accounts package all write about one sum.
        const matter = money(x) >= BIG ? `${money(x)}` : `${x.names[0] ?? x.title}|${x.ref}`;
        if (seen.has(matter) || seen.size >= ANSWERS_EACH) continue;
        seen.add(matter);
        const id = [t.ref, x.ref].sort().join('|');
        if (!out.has(id)) out.set(id, { asks: t, answers: x, why });
      }
    }
  }
  return [...out.values()];
}
