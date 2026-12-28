// src/lib/home/presence/diary.ts
//
// The family diary, and what each entry in it means for where people will be.
// PURE.
//
// A calendar is half commitments and half notes to self: "Fin pe" is a kit
// reminder, "School hols" shuts the school, "Dad London" takes one person out of
// the week, and "Plans" is nothing at all. The words alone do not say which, so
// each entry is READ once by jkai (`$lib/home-check`), which knows the household
// and what the owner has told it. This file holds what it may answer, what code
// allows of that answer, and what the forecast does with it.
//
// Whose word counts, first to last: the owner's ruling here; his calendar filter
// (`$lib/calendar/exclusions`); jkai's reading; and, before anything has been
// read, the two things code can tell by itself: a school break by its name, and
// a trip in the planner. An answer jkai is not sure of is shown and NOT used.

import { localClock, type Holiday, type PersonSpan } from './forecast';
import { isBreak } from './school-breaks';

const DAY = 86_400_000;
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const MIDNIGHT = /T00:00(:00(\.0+)?)?Z$/;
/** On this many dates or more in the window it is one standing thing, read once. */
const STANDING = 4;
/** Longer than a summer is a slip in the calendar. */
const MAX_BREAK = 60;

export const EFFECTS = ['ignore', 'school-off', 'away', 'off-work', 'out'] as const;
export type Effect = (typeof EFFECTS)[number];
export const EFFECT_LABEL: Record<Effect, string> = { ignore: 'Left out', 'school-off': 'No school', away: 'Away', 'off-work': 'Off work', out: 'Somewhere to be' };

export interface DiarySource { title: string; start: string; end: string | null; location: string | null; calendar: string }
/** One time it happens. `start` and `end` are minutes of the day; null is a whole day. */
export interface Occurrence { from: string; to: string; start: number | null; end: number | null }
export interface DiaryItem { key: string; title: string; location: string | null; calendar: string; standing: boolean; on: Occurrence[] }

export interface Reading {
  effect: Effect;
  who: string[];
  /** One plain sentence. */
  why: string;
  /** What he had told jkai that settled it, in his words. */
  because: string | null;
  sure: boolean;
  by: 'john' | 'filter' | 'jkai' | 'rule';
  /** What it was read from: other words are read again. */
  sig?: string;
  at?: string;
  /** The memory his word was written to, so saying otherwise replaces it. */
  memoryId?: string;
}
export type Readings = Record<string, Reading>;

export const TRIPS_CALENDAR = 'Trip planner';
export const titleKey = (s: string) => s.toLowerCase().replace(/\s+/g, ' ').trim();
const back = (date: string, n: number) => new Date(Date.parse(`${date}T12:00:00Z`) - n * DAY).toISOString().slice(0, 10);

/** When an entry is, on the family's clock. A whole day is written midnight to midnight, UTC, and ends the day AFTER its last. */
export function occurrenceOf(e: Pick<DiarySource, 'start' | 'end'>): Occurrence | null {
  const s = Date.parse(e.start), t = e.end ? Date.parse(e.end) : NaN;
  if (!Number.isFinite(s)) return null;
  if (DATE.test(e.start) || (MIDNIGHT.test(e.start) && (!e.end || MIDNIGHT.test(e.end)))) {
    const from = e.start.slice(0, 10), to = Number.isFinite(t) ? back(new Date(t).toISOString().slice(0, 10), 1) : from;
    return { from, to: to > from ? to : from, start: null, end: null };
  }
  const a = localClock(s), b = Number.isFinite(t) ? localClock(t) : null;
  return { from: a.date, to: b && b.date > a.date ? b.date : a.date, start: a.minute, end: b?.minute ?? null };
}

/** Every entry touching the window, each once; a standing one is one item with all its dates. */
export function diaryItems(sources: readonly DiarySource[], from: string, to: string): DiaryItem[] {
  const groups = new Map<string, { e: DiarySource; on: Map<string, Occurrence> }>();
  for (const e of sources) {
    const o = e.title.trim() ? occurrenceOf(e) : null;
    if (!o || o.to < from || o.from > to) continue;
    const k = titleKey(e.title), g = groups.get(k) ?? { e, on: new Map<string, Occurrence>() };
    g.on.set(`${o.from}|${o.to}|${o.start}`, o);
    groups.set(k, g);
  }
  const out: DiaryItem[] = [];
  for (const [k, { e, on }] of groups) {
    const all = [...on.values()].sort((a, b) => a.from.localeCompare(b.from) || (a.start ?? 0) - (b.start ?? 0));
    const base = { title: e.title.trim().slice(0, 140), location: e.location?.replace(/\s+/g, ' ').trim().slice(0, 120) || null, calendar: e.calendar };
    if (new Set(all.map((o) => o.from)).size >= STANDING) out.push({ key: k, ...base, standing: true, on: all });
    // Twice a year is twice: this dentist is not that one.
    else for (const date of new Set(all.map((o) => o.from))) out.push({ key: `${k}@${date}`, ...base, standing: false, on: all.filter((o) => o.from === date) });
  }
  return out.sort((a, b) => a.on[0].from.localeCompare(b.on[0].from) || a.key.localeCompare(b.key));
}

const wholeDays = (i: DiaryItem) => i.on.every((o) => o.start == null);
const longest = (i: DiaryItem) => Math.max(...i.on.map((o) => (Date.parse(o.to) - Date.parse(o.from)) / DAY + 1));

/** What code allows of an answer. One that cannot be so is kept, and not used. */
export function allowed(i: DiaryItem, r: Reading, household: readonly string[]): Reading {
  const who = r.who.filter((w) => household.includes(w)), no = (why: string): Reading => ({ ...r, who, sure: false, why });
  // Shown as somebody's, and nobody's day is changed by it: there is nothing to be unsure of.
  if (r.by === 'jkai' && !who.length && (r.effect === 'out' || (r.effect === 'away' && longest(i) < 2))) return { ...r, effect: 'out', who, sure: true };
  if (r.effect === 'away' && !who.length) return no('It takes somebody away, and does not say who.');
  if (r.effect === 'away' && !wholeDays(i) && longest(i) < 2) return no('Somebody is somewhere for part of a day, which is not being away.');
  if ((r.effect === 'school-off' || r.effect === 'off-work') && !wholeDays(i) && longest(i) < 2) return no('Only a whole day can be a day off.');
  if (r.effect === 'off-work' && !who.length) return no('Somebody is off work, and it does not say who.');
  if (r.effect === 'school-off' && longest(i) > MAX_BREAK) return no('Longer than a summer holiday, so probably a slip in the calendar.');
  if (r.effect === 'away' && longest(i) > 40) return no('Longer than any holiday, so probably a slip in the calendar.');
  return { ...r, who };
}

/** What can be said of an entry nobody has read. */
export function byRule(i: DiaryItem, household: readonly string[]): Reading | null {
  if (i.calendar === TRIPS_CALENDAR) return { effect: 'away', who: [...household], why: 'A trip in the planner, for everybody until it is read.', because: null, sure: true, by: 'rule' };
  if (isBreak(i.title) && longest(i) <= MAX_BREAK) return { effect: 'school-off', who: [], why: 'Named as a school break.', because: null, sure: true, by: 'rule' };
  return null;
}

export interface ReadItem extends DiaryItem { reading: Reading | null }

/** Each entry with the word that counts on it. `hidden`: titles his calendar filter leaves out. */
export function readDiary(items: readonly DiaryItem[], readings: Readings, hidden: ReadonlySet<string>, household: readonly string[]): ReadItem[] {
  return items.map((i) => {
    const kept = readings[i.key] ?? null;
    if (kept?.by === 'john') return { ...i, reading: allowed(i, kept, household) };
    if (hidden.has(titleKey(i.title))) return { ...i, reading: { effect: 'ignore', who: [], why: 'You left it out of the calendar.', because: null, sure: true, by: 'filter' } };
    const rule = byRule(i, household), read = kept && allowed(i, kept, household);
    // He planned the trip himself: jkai may say who is on it, and only he can say it is off.
    if (rule && i.calendar === TRIPS_CALENDAR && !(read?.sure && read.effect === 'away')) return { ...i, reading: rule };
    return { ...i, reading: read ?? rule };
  });
}

/** Unsure, and it would change whose days the habits are counted over: worth asking about even once it has gone by. */
export const toSettle = (i: ReadItem) => !!i.reading && !i.reading.sure && ['away', 'off-work', 'school-off'].includes(i.reading.effect);

/** Names that are noise every time they are in the diary. One left out once is not left out by its name. */
export function noiseTitles(items: readonly ReadItem[]): string[] {
  const by = new Map<string, boolean>();
  for (const i of items) { const k = titleKey(i.title); by.set(k, (by.get(k) ?? true) && i.reading?.effect === 'ignore' && i.reading.sure); }
  return [...by].filter(([, all]) => all).map(([k]) => k);
}

/** Somewhere to be, on a day. */
export interface Plan { key: string; title: string; who: string[]; date: string; start: number | null; end: number | null; location: string | null }
export interface DiaryEffects { holidays: Holiday[]; away: PersonSpan[]; offWork: PersonSpan[]; plans: Plan[] }

/** What the diary does to the forecast. An answer that is not sure does nothing. */
export function effectsOf(items: readonly ReadItem[]): DiaryEffects {
  const out: DiaryEffects = { holidays: [], away: [], offWork: [], plans: [] };
  for (const i of items) {
    const r = i.reading;
    if (!r?.sure || r.effect === 'ignore') continue;
    // Put in twice, ten minutes apart, is once.
    const on = r.effect === 'out' ? i.on.filter((o, n) => i.on.findIndex((x) => x.from === o.from) === n) : i.on;
    for (const o of on) {
      const spans = r.who.map((subject) => ({ subject, from: o.from, to: o.to, title: i.title }));
      if (r.effect === 'school-off') out.holidays.push({ from: o.from, to: o.to, label: i.title.slice(0, 60) });
      else if (r.effect === 'away') out.away.push(...spans);
      else if (r.effect === 'off-work') out.offWork.push(...spans);
      else out.plans.push({ key: i.key, title: i.title, who: r.who, date: o.from, start: o.start, end: o.to === o.from ? o.end : null, location: i.location });
    }
  }
  out.holidays.sort((a, b) => a.from.localeCompare(b.from));
  out.plans.sort((a, b) => a.date.localeCompare(b.date) || (a.start ?? 0) - (b.start ?? 0));
  return out;
}
