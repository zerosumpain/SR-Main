// src/lib/daydream/joined/lift.ts
//
// How good each kind of tie has turned out to be. PURE.
//
// John, 2026-12-26: "I want to be careful not to rule out pairs, sometimes there
// are random coincidences, but perhaps the scoring can be measured dynamically by
// how often suggestions are dismissed or acted on." So no kind of tie is ever
// shut out. Each one's record moves how far up the line it starts, between half
// and one and a half times, and a weak kind keeps a seat in every look
// (`toJudge`) to prove itself in.
//
// This is not the bar (`scoring.ts`): the bar is about what is at stake, and only
// "Fewer like this" raises it. Here one "Not this one" counts, but a little.

import type { Context } from './context';

export const TIES = ['code', 'clash', 'implied', 'answer', 'paper', 'subject', 'graph', 'sums', 'name', 'words', 'dates', 'money', 'word'] as const;
export type Tie = (typeof TIES)[number];
export const TIE_LABEL: Record<Tie, string> = {
  code: 'The same reference', clash: 'A clash in the diary', implied: 'A clash the diary implies', answer: 'One answers the other', paper: 'A paper that runs out', subject: 'About the same thing', graph: 'Tied in your graph', sums: 'Several of the same sums', name: 'The same name',
  words: 'Several unusual words', dates: 'The same days', money: 'The same sum paid', word: 'One unusual word',
};
/** What each starts out worth, before he has said anything about it: 1 is a sure thing. */
export const START: Record<Tie, number> = { code: 1, clash: 1, implied: 0.85, answer: 1, paper: 1, subject: 0.9, graph: 0.8, sums: 0.9, name: 0.75, words: 0.65, dates: 0.55, money: 0.35, word: 0.3 };

export type End = 'acted' | 'useful' | 'dismissed' | 'fewer' | 'ignored' | 'passed';
/** What an end is worth, and how much it is listened to. The model passing one over is not him, and there are a great many. */
const HEARD: Record<End, { good: number; weight: number }> = {
  acted: { good: 1, weight: 1.5 }, useful: { good: 1, weight: 1 }, dismissed: { good: 0, weight: 1 }, fewer: { good: 0, weight: 3 }, ignored: { good: 0, weight: 0.5 }, passed: { good: 0, weight: 0.1 },
};
export interface Ended { ties: string[]; contexts?: string[]; end: End }

export interface Record1 { good: number; heard: number; times: number; acted: number; dismissed: number; passed: number }
export interface Tally { ties: Partial<Record<Tie, Record1>>; pairs: Record<string, Record1>; all: Record1 }

const none = (): Record1 => ({ good: 0, heard: 0, times: 0, acted: 0, dismissed: 0, passed: 0 });
const add = (r: Record1, end: End) => {
  const h = HEARD[end];
  r.good += h.good * h.weight;
  r.heard += h.weight;
  r.times += 1;
  if (end === 'acted' || end === 'useful') r.acted += 1;
  if (end === 'passed') r.passed += 1;
  if (end === 'dismissed' || end === 'fewer') r.dismissed += 1;
};
/** "home+work": the meeting of two parts of his life, whichever way round. */
export const pairKey = (a: readonly Context[] | undefined, b: readonly Context[] | undefined): string | null => (a?.[0] && b?.[0] ? [a[0], b[0]].sort().join('+') : null);

export function tally(ended: readonly Ended[]): Tally {
  const t: Tally = { ties: {}, pairs: {}, all: none() };
  for (const e of ended) {
    add(t.all, e.end);
    for (const tie of new Set(e.ties)) if ((TIES as readonly string[]).includes(tie)) add((t.ties[tie as Tie] ??= none()), e.end);
    for (const p of new Set(e.contexts ?? [])) add((t.pairs[p] ??= none()), e.end);
  }
  return t;
}
export const NO_TALLY: Tally = { ties: {}, pairs: {}, all: none() };

/** Answers heard before a record outweighs the start it was given. */
const SURE = 8;
export const LIFT_LOW = 0.5;
export const LIFT_HIGH = 1.5;
/** Better or worse than the rest: 1 with no record, or one like everybody's. */
export function liftOf(r: Record1 | undefined, all: Record1): number {
  if (!r?.heard) return 1;
  const usual = (all.good + 1) / (all.heard + 3);
  const mine = (r.good + SURE * usual) / (r.heard + SURE);
  return Math.max(LIFT_LOW, Math.min(LIFT_HIGH, mine / usual));
}
