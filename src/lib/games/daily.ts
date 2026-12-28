// Today's game — the rules, as pure functions over one small book.
//
// Every other game here needs people free at the same moment. This one does
// not: each London day has one five-letter word and one family question, the
// same for everybody, played whenever somebody has two minutes. What the
// others did stays hidden until you have finished, so nobody is spoiled.
//
// The word is Wordle Race's: its answers, its marks, six guesses. The book
// keeps the last KEEP_DAYS days, holds no names (they are looked up when it
// is read) and is one `app_settings` row (`daily.server`).

import { FAMILY_TZ } from './results';
import { GameError } from './tap-duel';
import { ANSWERS } from './words/answers';
import { MAX_GUESSES, WORD_LENGTH, isWord, mark, type Mark } from './wordle-race';
import { QUESTIONS } from './daily-questions';

export const KEEP_DAYS = 35;
/** The commonest words: a child should know every answer. */
export const POOL = 900;
/** Somebody who has not played for this long is not nudged. */
export const NUDGE_DAYS = 14;

export interface DailyPlay {
  guesses: string[];
  /** When the word was solved or given its last guess; null while unfinished. */
  doneAt: number | null;
  solved: boolean;
  /** The player id picked for the question, and when. */
  vote: string | null;
}

export interface DailyDay {
  date: string;
  word: string;
  question: string;
  plays: Record<string, DailyPlay>;
  /** The one nudge of the day has been sent. */
  nudged?: boolean;
}

export interface DailyBook {
  /** Oldest first. */
  days: DailyDay[];
}

/** The London date an instant falls on, "2026-12-27". */
export function londonDay(now: number): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: FAMILY_TZ, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(now));
}

const dayNumber = (date: string) => Math.round(Date.parse(`${date}T00:00:00Z`) / 86_400_000);

export function dayBefore(date: string, by = 1): string {
  return new Date((dayNumber(date) - by) * 86_400_000).toISOString().slice(0, 10);
}

/** Anything stored → a book this code can use; a bad day is dropped, not thrown on. */
export function parseBook(raw: unknown): DailyBook {
  const days: DailyDay[] = [];
  const list = raw && typeof raw === 'object' ? (raw as { days?: unknown }).days : null;
  for (const d of Array.isArray(list) ? list : []) {
    if (!d || typeof d !== 'object') continue;
    const { date, word, question, plays, nudged } = d as Record<string, unknown>;
    if (typeof date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(date) || typeof word !== 'string' || typeof question !== 'string') continue;
    const kept: Record<string, DailyPlay> = {};
    for (const [id, p] of Object.entries((plays ?? {}) as Record<string, Partial<DailyPlay> | null>)) {
      if (!p || typeof p !== 'object') continue;
      kept[id] = {
        guesses: Array.isArray(p.guesses) ? p.guesses.filter((g): g is string => typeof g === 'string').slice(0, MAX_GUESSES) : [],
        doneAt: typeof p.doneAt === 'number' ? p.doneAt : null,
        solved: p.solved === true,
        vote: typeof p.vote === 'string' ? p.vote : null,
      };
    }
    days.push({ date, word, question, plays: kept, ...(nudged === true ? { nudged: true } : {}) });
  }
  days.sort((a, b) => a.date.localeCompare(b.date));
  return { days };
}

/** One of `items` not among `used`, by `roll` (0…1); any of them once all are used. */
function fresh(items: readonly string[], used: ReadonlySet<string>, roll: number): string {
  const left = items.filter((x) => !used.has(x));
  const from = left.length ? left : items;
  return from[Math.min(from.length - 1, Math.floor(roll * from.length))];
}

/**
 * The day's entry, dealt the first time anybody looks. `rng` is real chance,
 * not a seed from the date: this file is public, and a word worked out from
 * the date could be worked out by a clever twelve-year-old. A question comes
 * back only after the days kept have forgotten it.
 */
export function openDay(book: DailyBook, now: number, rng: () => number): DailyDay {
  const date = londonDay(now);
  const have = book.days.find((d) => d.date === date);
  if (have) return have;
  const day: DailyDay = {
    date,
    word: fresh(ANSWERS.slice(0, POOL), new Set(book.days.map((d) => d.word)), rng()),
    question: fresh(QUESTIONS, new Set(book.days.map((d) => d.question)), rng()),
    plays: {},
  };
  book.days.push(day);
  book.days.sort((a, b) => a.date.localeCompare(b.date));
  if (book.days.length > KEEP_DAYS) book.days.splice(0, book.days.length - KEEP_DAYS);
  return day;
}

function playOf(day: DailyDay, id: string): DailyPlay {
  return (day.plays[id] ??= { guesses: [], doneAt: null, solved: false, vote: null });
}

/** The day a move is for. A phone left open past midnight is told, not quietly given the new word. */
function dayFor(book: DailyBook, date: unknown, now: number, rng: () => number): DailyDay {
  const day = openDay(book, now, rng);
  if (date !== day.date) throw new GameError(409, 'A new day, a new word: today’s game has just changed.');
  return day;
}

/** One guess. Returns true when it finished the word for this player. */
export function guess(book: DailyBook, id: string, input: { date: unknown; word: unknown }, now: number, rng: () => number): boolean {
  const day = dayFor(book, input.date, now, rng);
  const word = typeof input.word === 'string' ? input.word.trim().toLowerCase() : '';
  if (word.length !== WORD_LENGTH) throw new GameError(400, `Five letters, please.`);
  if (day.plays[id]?.doneAt != null) throw new GameError(409, 'You have finished today’s word.');
  if (!isWord(word)) throw new GameError(400, 'Not in the word list.');
  if (day.plays[id]?.guesses.includes(word)) throw new GameError(400, 'You have tried that one.');
  const p = playOf(day, id);
  p.guesses.push(word);
  p.solved = word === day.word;
  if (p.solved || p.guesses.length >= MAX_GUESSES) p.doneAt = now;
  return p.doneAt !== null;
}

/** Answer the question; it can be changed until the day ends. */
export function vote(book: DailyBook, id: string, input: { date: unknown; for: unknown }, people: ReadonlySet<string>, now: number, rng: () => number): void {
  const day = dayFor(book, input.date, now, rng);
  if (typeof input.for !== 'string' || !people.has(input.for)) throw new GameError(400, 'Pick somebody in the family.');
  playOf(day, id).vote = input.for;
}

/** Days in a row finished, up to today (a day not yet finished does not break it). */
export function streak(book: DailyBook, id: string, today: string): number {
  const done = new Set(book.days.filter((d) => d.plays[id]?.doneAt != null).map((d) => d.date));
  let at = done.has(today) ? today : dayBefore(today);
  let n = 0;
  while (done.has(at)) {
    n++;
    at = dayBefore(at);
  }
  return n;
}

/** Six points for one guess down to one for six; nothing for a word not found. */
export function points(p: DailyPlay | undefined): number {
  return p?.solved ? MAX_GUESSES + 1 - p.guesses.length : 0;
}

/** The dates of this week so far, Monday first. */
export function weekOf(today: string): string[] {
  const weekday = (new Date(`${today}T00:00:00Z`).getUTCDay() + 6) % 7;
  return Array.from({ length: weekday + 1 }, (_, i) => dayBefore(today, weekday - i));
}

export interface DailyPerson {
  id: string;
  name: string;
}

const NOBODY = 'Someone who has left';

/** Votes for a question, most first; `names` turns ids into people. */
function tally(day: DailyDay, names: ReadonlyMap<string, string>): { id: string; name: string; votes: number }[] {
  const count = new Map<string, number>();
  for (const p of Object.values(day.plays)) if (p.vote) count.set(p.vote, (count.get(p.vote) ?? 0) + 1);
  return [...count]
    .map(([id, votes]) => ({ id, name: names.get(id) ?? NOBODY, votes }))
    .sort((a, b) => b.votes - a.votes || a.name.localeCompare(b.name));
}

/** The day as one person's phone may see it. */
export function toWire(book: DailyBook, me: DailyPerson, people: readonly DailyPerson[], now: number, rng: () => number) {
  const day = openDay(book, now, rng);
  const everyone = people.some((p) => p.id === me.id) ? people : [...people, me];
  const names = new Map(everyone.map((p) => [p.id, p.name]));
  const mine = day.plays[me.id];
  const done = mine?.doneAt != null;
  const yesterday = book.days.find((d) => d.date === dayBefore(day.date));
  const week = new Set(weekOf(day.date));
  const weekDays = book.days.filter((d) => week.has(d.date));
  const rows = (p: DailyPlay): { word: string; marks: Mark[] }[] => p.guesses.map((g) => ({ word: g, marks: mark(day.word, g) }));
  return {
    date: day.date,
    meId: me.id,
    word: {
      length: WORD_LENGTH,
      max: MAX_GUESSES,
      guesses: mine ? rows(mine) : [],
      done,
      solved: mine?.solved === true,
      answer: done ? day.word : null,
    },
    /** Everyone else who has started. How they did is null until I have finished. */
    others: everyone
      .filter((p) => p.id !== me.id && (day.plays[p.id]?.guesses.length ?? 0) > 0)
      .map((p) => {
        const play = day.plays[p.id];
        return {
          id: p.id,
          name: p.name,
          done: play.doneAt !== null,
          solved: done && play.doneAt !== null ? play.solved : null,
          marks: done ? rows(play).map((r) => r.marks) : null,
        };
      }),
    question: {
      text: `Who ${day.question}`,
      people: everyone.map((p) => ({ id: p.id, name: p.name })),
      mine: mine?.vote ?? null,
      /** Shown once I have answered, so nobody just follows the crowd. */
      tally: mine?.vote ? tally(day, names) : null,
      answered: Object.values(day.plays).filter((p) => p.vote).length,
    },
    yesterday: yesterday
      ? { word: yesterday.word, question: `Who ${yesterday.question}`, tally: tally(yesterday, names) }
      : null,
    streak: streak(book, me.id, day.date),
    week: everyone
      .map((p) => ({
        id: p.id,
        name: p.name,
        points: weekDays.reduce((n, d) => n + (d.date === day.date && !done && p.id !== me.id ? 0 : points(d.plays[p.id])), 0),
        played: weekDays.filter((d) => d.plays[p.id]?.doneAt != null).length,
      }))
      .filter((p) => p.played > 0)
      .sort((a, b) => b.points - a.points || a.name.localeCompare(b.name)),
    serverNow: now,
  };
}

export type DailyWire = ReturnType<typeof toWire>;

/**
 * Who to tell that `by` has finished: people who play this, and have not
 * started today. Once a day, between breakfast and bedtime, so it is an
 * invitation and not a nag. Marks the day as nudged when it returns anybody.
 */
export function nudge(book: DailyBook, by: string, now: number): string[] {
  const day = book.days.find((d) => d.date === londonDay(now));
  if (!day || day.nudged) return [];
  const hour = Number(new Intl.DateTimeFormat('en-GB', { timeZone: FAMILY_TZ, hour: '2-digit', hour12: false }).format(new Date(now)));
  if (hour < 8 || hour >= 20) return [];
  const since = dayBefore(day.date, NUDGE_DAYS);
  const regulars = new Set(book.days.filter((d) => d.date >= since && d.date < day.date).flatMap((d) => Object.keys(d.plays)));
  const ids = [...regulars].filter((id) => id !== by && !day.plays[id]?.guesses.length);
  if (ids.length) day.nudged = true;
  return ids;
}

/** Everything about these players out of the book: their plays, and votes for them. */
export function forget(book: DailyBook, ids: readonly string[]): DailyBook {
  const gone = new Set(ids);
  return {
    days: book.days.map((d) => ({
      ...d,
      plays: Object.fromEntries(
        Object.entries(d.plays)
          .filter(([id]) => !gone.has(id))
          .map(([id, p]) => [id, p.vote && gone.has(p.vote) ? { ...p, vote: null } : p]),
      ),
    })),
  };
}
