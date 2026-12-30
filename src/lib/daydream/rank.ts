// src/lib/daydream/rank.ts
//
// What is looked at first, and why. PURE and client-safe: the page that shows
// the ranking explains it with these same numbers.
//
// John, 2026-12-25: "prioritise what is relevant or more urgent based on when it
// has been flagged. An email 2 years ago isn't likely to be as relevant today as
// one in the past week." So there is ONE queue, new mail and the back catalogue
// together, and five things put an item up it. Age counts twice: a fresh email
// scores for being fresh, and an old request with no date on it fades, because
// it has been answered or has not mattered. A date still ahead does not fade.
//
// John, 2026-12-26: "Emails direct to me or responding to me are likely to be
// important." The other four gave up a fifth each to make room for that, so mail
// no person wrote to him keeps the order it had.
//
// Code does this, for nothing. A model sees only what comes out on top.

import { aboutOne, type Aim } from '$lib/brain/serves';
import { addDays, isFailedRun, isMarketing, money, writtenToHim, type BacklogItem } from './mail-room';

export const PARTS = ['recent', 'date', 'ask', 'you', 'stake'] as const;
export type Part = (typeof PARTS)[number];
/** And one that only something serving an ambition of his has. */
export type ShownPart = Part | 'ambition';
export type Points = Record<Part, number> & { ambition?: number };

/** A date about to pass is worth more than being new: last year's renewal due this week goes before today's receipt. */
export const PART_MAX: Record<ShownPart, number> = { recent: 28, date: 32, ask: 12, you: 20, stake: 8, ambition: 20 };
export const PART_LABEL: Record<ShownPart, string> = { recent: 'How recent', date: 'A date ahead', ask: 'Asks something', you: 'Written to you', stake: 'Money or a change', ambition: 'Serves an ambition' };
/** The parts to show for these: the ambition one only where something has it. */
export const partsShown = (rows: ReadonlyArray<{ points?: Partial<Points> }>): ShownPart[] => (rows.some((r) => r.points?.ambition) ? [...PARTS, 'ambition'] : [...PARTS]);

/** Days in which being recent halves. */
export const RECENT_HALF_LIFE = 14;
/** Days in which a request with no date on it halves. */
export const ASK_HALF_LIFE = 30;
/** A person wrote to him first. An answer to something he wrote is worth the whole of `you`. */
export const DIRECT = 12;
/** Marketing counts for this much of what it says. */
export const MARKETING = 0.5;
/** And a failed run for this much: a coding session is already on it. */
export const FAILED_RUN = 0.2;

/** The rules in words, for the page. */
export const PART_RULE: Record<ShownPart, string> = {
  recent: `Up to ${PART_MAX.recent} on the day it arrives, and half as much every ${RECENT_HALF_LIFE} days after. A year on, it is nothing.`,
  date: `Up to ${PART_MAX.date} for a date still ahead: all of it inside three days, less the further off it is. Its age does not matter.`,
  ask: `${PART_MAX.ask} when somebody is waiting on you. With no date on it, that halves every ${ASK_HALF_LIFE} days.`,
  you: `${PART_MAX.you} for an answer to something you wrote, until you write back, and ${DIRECT} when a person wrote to you. Nothing for a machine, a list, or being copied in. It halves every ${ASK_HALF_LIFE} days.`,
  stake: `Up to ${PART_MAX.stake} for the money in it, and for a price or a term that moved.`,
  ambition: `${PART_MAX.ambition} when it is about one of your ambitions. It halves with age as being recent does, unless a date is still ahead.`,
};

const DAY_MS = 86_400_000;
const daysTo = (day: string, today: string) => Math.round((Date.parse(`${day}T00:00:00Z`) - Date.parse(`${today}T00:00:00Z`)) / DAY_MS);
export const fade = (days: number, half: number): number => 2 ** (-Math.max(0, days) / half);

const datePoints = (n: number): number => (n <= 3 ? PART_MAX.date : n <= 7 ? 27 : n <= 14 ? 22 : n <= 30 ? 14 : n <= 90 ? 6 : 2);

export interface Ranked {
  score: number;
  points: Points;
  /** What earned each, in words. Empty when it earned nothing. */
  why: Record<Part, string> & { ambition?: string };
}

const inDays = (n: number) => (n === 0 ? 'today' : n === 1 ? 'tomorrow' : n < 0 ? `${-n} day${n === -1 ? '' : 's'} ago` : `in ${n} days`);
const agoWords = (n: number) => (n <= 0 ? 'Arrived today' : n === 1 ? 'Arrived yesterday' : n < 60 ? `Arrived ${n} days ago` : `Arrived ${Math.round(n / 30)} months ago`);

/** What an item says, to look for an ambition in. */
const textOf = (item: BacklogItem): string => [item.title, item.facts?.summary, ...(item.facts?.asks ?? []).map((a) => a.what), ...(item.facts?.documents ?? []).map((d) => `${d.name} ${d.summary}`)].filter(Boolean).join(' ');

/** Where one item belongs in the queue, 0 to 100, with its working. `aims`: the active ambitions. */
export function rankItem(item: BacklogItem, now: Date, aims: readonly Aim[] = []): Ranked {
  const today = now.toISOString().slice(0, 10);
  const f = item.facts;
  const age = Math.max(0, -daysTo(item.observedAt.slice(0, 10), today));
  const run = isFailedRun(item);
  const why: Ranked['why'] = { recent: `${agoWords(age)}${run ? '. A failed run, which a session follows up' : ''}`, date: '', ask: '', you: '', stake: '' };

  const by = item.actionBy ?? f?.action?.by ?? null;
  // When a run finished is not a date ahead.
  const dates = run ? [] : [...(f?.dates ?? []).map((d) => ({ day: d.date, label: d.label || d.kind })), ...(by ? [{ day: by, label: 'To do by' }] : [])]
    // A deadline of his missed by a day or two is as pressing as one tomorrow.
    .filter((d) => d.day >= today || (d.day === by && item.needsAction && d.day >= addDays(today, -3)))
    .sort((a, b) => a.day.localeCompare(b.day));
  const next = dates[0] ?? null;
  if (next) why.date = `${next.label || 'A date'} ${inDays(daysTo(next.day, today))}`;

  const waiting = f?.asks.find((a) => a.waitingOn === 'me')?.what ?? f?.action?.what ?? null;
  const asks = item.needsAction || !!f?.asks.some((a) => a.waitingOn === 'me');
  if (asks) why.ask = waiting ?? 'Something to do';

  const to = writtenToHim(item);
  why.you = to === 'reply' ? 'Answers what you wrote' : to === 'direct' ? 'A person wrote to you' : '';

  const most = [...(f?.amounts ?? [])].sort((a, b) => Math.abs(b.minor) - Math.abs(a.minor))[0];
  const minor = most ? Math.abs(most.minor) : 0;
  const cash = minor >= 50_000 ? 5 : minor >= 10_000 ? 3 : minor >= 2_000 ? 2 : 0;
  why.stake = [cash && most ? money(minor, most.currency) : '', f?.change ? `changed: ${f.change.what}` : ''].filter(Boolean).join(', ');

  const part = run ? FAILED_RUN : isMarketing(item) ? MARKETING : 1;
  const points: Points = {
    recent: Math.round(PART_MAX.recent * fade(age, RECENT_HALF_LIFE) * part),
    date: next ? Math.round(datePoints(daysTo(next.day, today)) * part) : 0,
    ask: asks ? Math.round(PART_MAX.ask * (next ? 1 : fade(age, ASK_HALF_LIFE)) * part) : 0,
    you: to ? Math.round((to === 'reply' ? PART_MAX.you : DIRECT) * fade(age, ASK_HALF_LIFE) * part) : 0,
    stake: Math.round(Math.min(PART_MAX.stake, cash + (f?.change ? 3 : 0)) * part),
  };
  const aim = aims.length ? aboutOne(textOf(item), aims) : null;
  if (aim) {
    points.ambition = Math.round(PART_MAX.ambition * (next ? 1 : fade(age, RECENT_HALF_LIFE)) * part);
    why.ambition = 'About one of your ambitions';
  }
  return { score: Math.min(100, PARTS.reduce((n, p) => n + points[p], points.ambition ?? 0)), points, why };
}

/** Highest first. Level ones by sender, so what one firm has been doing lands on one table; then the newest. */
export function inOrder<T extends { item: BacklogItem; rank: Ranked }>(rows: readonly T[]): T[] {
  return [...rows].sort((a, b) =>
    b.rank.score - a.rank.score || (a.item.senderDomain ?? '~').localeCompare(b.item.senderDomain ?? '~') || b.item.observedAt.localeCompare(a.item.observedAt));
}

/** Seats one sender can have in a look. A firm that writes forty times a day is still one firm. */
export const SEATS_EACH = 2;
/** Behind these are people, not one sender. */
const PEOPLE = /^(gmail|googlemail|outlook|hotmail|live|msn|icloud|me|mac|yahoo|btinternet|sky|aol)\./i;

/** The next look's seats first, then everything else, both best first. Seats nobody else wants are not left empty. */
export function seatsFirst<T extends { item: BacklogItem }>(ordered: readonly T[], seats: number): T[] {
  const had = new Map<string, number>();
  const seated = new Set<T>();
  for (const r of ordered) {
    if (seated.size >= seats) break;
    const from = r.item.senderDomain;
    if (from && !PEOPLE.test(from)) {
      const n = had.get(from) ?? 0;
      if (n >= SEATS_EACH) continue;
      had.set(from, n + 1);
    }
    seated.add(r);
  }
  for (const r of ordered) {
    if (seated.size >= seats) break;
    seated.add(r);
  }
  return [...ordered.filter((r) => seated.has(r)), ...ordered.filter((r) => !seated.has(r))];
}
