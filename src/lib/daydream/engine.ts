// src/lib/daydream/engine.ts
//
// One look, as a picture that can be played: where each thing is at any moment,
// and what weight it has gained by then. PURE and client-safe; drawn by
// `components/jkai/daydream/engine`.
//
// A thing comes in from its stream, stops at each weight that gave it points,
// and takes its seat with a bar as long as its score. What was read to check
// happens next, and then each thing is kept or passed over. The points, the
// order and the outcome are the record's own. Only the pace is made up: the
// real ranking takes no time at all, and the model reads the table as one.

import type { Came, JoinPoints, Look, LookNow, LookPart } from './looks';
import { PART_RULE, type Points } from './rank';

/** In the order they are stacked: neighbours that a colour-blind reader can tell apart (dataviz validator, 2026-12-26: `near` between `fit` and `date` parts the two that were closest; `you` between `ask` and `stake` leaves the closest pair as it was). */
export const WEIGHTS = ['fit', 'near', 'date', 'recent', 'ask', 'you', 'stake', 'ambition'] as const;
export type Weight = (typeof WEIGHTS)[number];

/** One paint, one weight, everywhere daydream draws a score. Paints from sr-grounds.css; `on` is what is written on it. */
export const WEIGHT: Record<Weight, { label: string; short: string; paint: string; on: string }> = {
  fit: { label: 'How well they fit', short: 'Fit', paint: 'var(--c-leaf)', on: 'var(--c-ink)' },
  near: { label: 'Time and place', short: 'Time', paint: 'var(--c-olive)', on: 'var(--c-paper)' },
  date: { label: 'A date ahead', short: 'Date', paint: 'var(--c-orange)', on: 'var(--c-ink)' },
  recent: { label: 'How recent', short: 'Recent', paint: 'var(--c-petrol)', on: 'var(--c-paper)' },
  ask: { label: 'Asks something', short: 'Asks', paint: 'var(--c-pale)', on: 'var(--c-ink)' },
  you: { label: 'Written to you', short: 'To you', paint: 'var(--c-burnt)', on: 'var(--c-paper)' },
  stake: { label: 'Money or a change', short: 'Money', paint: 'var(--c-rust)', on: 'var(--c-paper)' },
  ambition: { label: 'Serves an ambition', short: 'Aim', paint: 'var(--c-deep)', on: 'var(--c-paper)' },
};
/** Drawn only where something has some: the two a join has, and the one for an ambition. */
export const SOMETIMES: ReadonlySet<Weight> = new Set(['fit', 'near', 'ambition']);

/** What each gives to things that go together (`joined/worth.ts`, `promisePoints`), in words. */
const JOIN_RULE: Record<Weight, string> = {
  fit: 'Up to 26: for coming from three kinds of place or more, and for how rare the thing they share is. All of these but time and place count only as far as the things are likely to belong together.',
  near: '12 when they clash, 10 when the diary only implies it, 8 when they are on the same days, and 4 when they are within three days of each other.',
  recent: 'Up to 12, by the newest of them, and half as much every 14 days.',
  date: '28 for a date inside a week, 20 inside a month, 10 inside three, and 4 after that.',
  ask: '18 when one of them asks something of you.',
  you: '14 when one of them answers something you wrote, and 8 when a person wrote one of them to you.',
  stake: 'Up to 16, by the most money paid or owed in any one of them (a limit or a budget is not money you stand to lose), and 12 more when a price or a term in one has changed.',
  ambition: '20 when what they share is about one of your ambitions.',
};
export const ruleOf = (w: Weight, joined: boolean): string => (joined || w === 'fit' || w === 'near' ? JOIN_RULE[w] : PART_RULE[w]);

export interface Seg {
  weight: Weight;
  points: number;
}

/** Only the weights that gave it something. */
export const segsOf = (p: Partial<Points & JoinPoints> | undefined): Seg[] =>
  WEIGHTS.flatMap((weight) => { const points = p?.[weight] ?? 0; return points > 0 ? [{ weight, points }] : []; });

export interface Thing {
  id: string;
  title: string;
  /** Short, for the label it travels under. */
  name: string;
  /** Which streams it came from. */
  streams: string[];
  meta: string;
  href: string | null;
  older: boolean;
  segs: Seg[];
  score: number;
  /** Null while nobody has decided. */
  came: Came | null;
  /** Why it was put together, or what earned its points. */
  because: string[];
  /** What came of it, in words. */
  why: string | null;
  noteId: string | null;
  /** For things that go together: each of them, what ties them, and how likely that makes it (0 to 1). */
  parts?: LookPart[];
  ties?: string[];
  relevance?: number;
}

export interface SubjectWords {
  from: string;
  says: string;
  day: string;
  href: string | null;
  stream: string;
}

const GONE = 'An item that is no longer there';
const dayWords = (iso: string) => new Date(`${iso}T12:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Europe/London' });
const item = (id: string, points: Points | undefined, about: Readonly<Record<string, SubjectWords>>) => {
  const s = about[id];
  return { id, name: s?.from ?? 'Gone', title: s?.says || GONE, streams: [s?.stream ?? 'Email'], meta: s ? `${s.from}, ${dayWords(s.day)}` : '', href: s?.href ?? null, segs: segsOf(points) };
};
const question = (label: string, came: Came | null, why: string | null): Thing =>
  ({ id: 'question', name: label, title: label, streams: ['A question'], meta: 'Set by the clock', href: null, older: false, segs: [], score: 0, came, because: [], why, noteId: null });

const NO_REASON = 'It gave no reason.';

/** The things in a past look, in the order they sat. */
const alsoFor = <T extends { meta: string }>(x: T, more = 0): T => (more ? { ...x, meta: `${x.meta}, and ${more} more like it` } : x);

export function thingsOfLook(look: Look, about: Readonly<Record<string, SubjectWords>>, notes: Readonly<Record<string, string>> = {}): Thing[] {
  if (look.question) {
    const n = look.question.notes;
    const down = (look.checks ?? []).filter((c) => c.went === 'held');
    return [question(look.question.label, n ? 'note' : down.length ? 'held' : 'passed', n ? `${n} ${n === 1 ? 'note' : 'notes'} written` : (down[0]?.why ?? 'Nothing worth telling you'))];
  }
  // A note that was thrown out has no thing to belong to, so its absence is said beside the ones without a reason.
  const none = look.refused.length ? `${NO_REASON} A note it wrote was thrown out by the checks.` : NO_REASON;
  return [
    ...look.items.map((i): Thing => ({
      ...alsoFor(item(i.id, i.points, about), i.more), older: i.older, score: i.score, came: i.came, because: [], noteId: i.noteId ?? null,
      why: i.came === 'note' ? (notes[i.noteId ?? ''] ?? 'A note') : i.came === 'held' ? (look.checks?.find((c) => c.id === i.noteId)?.why ?? 'The second look knocked its note down') : i.came === 'unread' ? 'The model did not answer, so it went back in the queue' : (i.why ?? none),
    })),
    ...look.groups.map((g): Thing => ({
      id: g.key, name: g.title, title: g.title, streams: [...new Set(g.parts.map((p) => p.stream))], meta: g.parts.map((p) => p.title).join(' + '), href: null, older: false, parts: g.parts, ties: g.ties, relevance: g.relevance,
      segs: segsOf(g.points), score: g.promise, came: g.came, because: g.because, noteId: null,
      why: [g.worth === undefined ? '' : `Judged worth ${g.worth}, and ${g.stake} needs ${g.bar}.`, g.why ?? (g.came === 'note' ? '' : g.came === 'unread' ? 'The model did not answer, so it waits.' : none)].filter(Boolean).join(' ') || null,
    })),
  ];
}

/** What is on the table this minute. Nothing has been decided about any of it. */
export function thingsOfNow(now: LookNow, about: Readonly<Record<string, SubjectWords>>): Thing[] {
  if (now.kind === 'question') return [question(now.question ?? 'One question about your life', null, null)];
  return [
    ...now.items.map((i): Thing => ({ ...item(i.id, i.points, about), older: !!i.older, score: i.score, came: null, because: [], why: null, noteId: null })),
    ...now.groups.map((g, i): Thing => ({ id: `group-${i}`, name: g.title, title: g.title, streams: [...new Set((g.parts ?? []).map((p) => p.stream))], meta: (g.parts ?? []).map((p) => p.title).join(' + '), href: null, older: false, parts: g.parts, ties: g.ties, relevance: g.relevance, segs: segsOf(g.points), score: g.score, came: null, because: g.because ?? [], why: null, noteId: null })),
  ];
}

/** The top of the queue: what the next look will take. */
export function thingsOfQueue(lines: ReadonlyArray<{ id: string; older: boolean; more?: number; score: number; points: Points; why: Record<string, string> }>, about: Readonly<Record<string, SubjectWords>>): Thing[] {
  return lines.map((l) => ({ ...alsoFor(item(l.id, l.points, about), l.more), older: l.older, score: l.score, came: null, because: Object.values(l.why).filter(Boolean), why: null, noteId: null }));
}

// ── The run ─────────────────────────────────────────────────────────────────

/** Milliseconds: between one thing setting out and the next, for one leg, for one thing read, and between outcomes. */
export const PACE = { apart: 430, leg: 460, read: 950, out: 260 } as const;

export interface Plan {
  /** By thing: when it sets out, passes each weight, sits, and is decided (null when nobody has). */
  things: Array<{ out: number; weights: number[]; seat: number; decided: number | null }>;
  /** When each thing read was read. */
  reads: number[];
  /** Everybody is seated. */
  seated: number;
  end: number;
}

export function planOf(things: readonly Thing[], reads: number): Plan {
  const legs = things.map((t, i) => {
    const out = i * PACE.apart;
    const weights = t.segs.map((_, k) => out + (k + 1) * PACE.leg);
    return { out, weights, seat: out + (t.segs.length + 1) * PACE.leg };
  });
  const seated = Math.max(0, ...legs.map((l) => l.seat));
  const readAt = Array.from({ length: reads }, (_, i) => seated + (i + 1) * PACE.read);
  const from = (readAt.at(-1) ?? seated) + PACE.read;
  const plan = legs.map((l, i) => ({ ...l, decided: things[i].came ? from + i * PACE.out : null }));
  return { things: plan, reads: readAt, seated, end: Math.max(seated, readAt.at(-1) ?? 0, ...plan.map((l) => l.decided ?? 0)) };
}

export type Where =
  | { at: 'waiting' }
  /** Between two stops: 0 is its stream, 1… its weights, the last its seat. `f` is how far along the leg. */
  | { at: 'moving'; leg: number; f: number }
  | { at: 'seat' }
  | { at: 'decided' };

/** Where a thing is at `t`, and how many of its weights it has by then. */
export function whereIs(p: Plan['things'][number], t: number): { where: Where; gained: number } {
  const gained = p.weights.filter((w) => w <= t).length;
  if (t < p.out) return { where: { at: 'waiting' }, gained: 0 };
  if (t < p.seat) return { where: { at: 'moving', leg: gained, f: Math.min(1, Math.max(0, (t - p.out - gained * PACE.leg) / PACE.leg)) }, gained };
  return { where: { at: p.decided !== null && t >= p.decided ? 'decided' : 'seat' }, gained };
}

/** The moments something is settled: a seat taken, a thing read, an outcome. "Next step" goes from one to the next. */
export function marks(p: Plan): number[] {
  return [...new Set([...p.things.map((x) => x.seat), ...p.reads, ...p.things.flatMap((x) => (x.decided === null ? [] : [x.decided]))])].sort((a, b) => a - b);
}

/** What each weight has handed out by `t`: points, and to how many. */
export function handedOut(things: readonly Thing[], p: Plan, t: number): Record<Weight, { points: number; things: number }> {
  const sum = Object.fromEntries(WEIGHTS.map((w) => [w, { points: 0, things: 0 }])) as Record<Weight, { points: number; things: number }>;
  things.forEach((x, i) => x.segs.forEach((s, k) => {
    if (p.things[i].weights[k] > t) return;
    sum[s.weight].points += s.points;
    sum[s.weight].things += 1;
  }));
  return sum;
}

/** Which parts of life meet in it, in words. */
export const livesIn = (t: Pick<Thing, 'parts'>): string[] => [...new Set((t.parts ?? []).flatMap((p) => p.contexts ?? []))];
export const oddsInWords = (relevance: number): string => (relevance >= 0.9 ? 'Almost surely belong together' : relevance >= 0.5 ? 'May well belong together' : 'A long shot');

/** The weight that gave it most, or null when nothing did. */
export const mostly = (t: Pick<Thing, 'segs'>): Weight | null => [...t.segs].sort((a, b) => b.points - a.points)[0]?.weight ?? null;

/** Points taken off, or lost to the ceiling: the score is not always the sum. */
export const gap = (t: Pick<Thing, 'segs' | 'score'>): number => t.score - t.segs.reduce((n, s) => n + s.points, 0);
