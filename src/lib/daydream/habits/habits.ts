// src/lib/daydream/habits/habits.ts
//
// Habits: a moment in his day, and what daydream thinks about when it comes.
// PURE and client-safe: the Schedule page draws and checks with it, and the
// worker decides with it.
//
// John, 2026-12-27: "I want non standard triggers to fire specific types of
// daydreams. For example, if I have travelled somewhere, after I have arrived and
// dwelled in a similar location for a while … I want to bake in habits like that."

import { metresBetween } from '$lib/home/presence/cluster';

const MINUTE = 60_000;
const HOUR = 3_600_000;

export type When =
  /** He has stayed put. `km`: at least this far from home. `match`: only somewhere with this in its name. */
  | { kind: 'settled'; minutes: number; km: number; match: string }
  /** He is on the road to somewhere he goes. */
  | { kind: 'heading' }
  /** Home again after this long out. */
  | { kind: 'home'; hours: number }
  /** Something in the diary is this close. `match`: only an entry with this in its title. */
  | { kind: 'diary'; minutes: number; match: string }
  /** A time of the week. 0 is Sunday. */
  | { kind: 'clock'; days: number[]; at: string };
export type Kind = When['kind'];

export interface Habit {
  id: string;
  name: string;
  on: boolean;
  when: When;
  /** What to think about, in his words. Empty: whatever the moment makes useful. */
  ask: string;
  /** Looks that ask a model, in one day. */
  perDay: number;
  /** It may ring his phone. Otherwise what it finds waits on the page. */
  ring: boolean;
}

/** The two that were live before there was a page for them keep their ring. The rest are quiet until he says. */
export const STOCK: readonly Habit[] = [
  { id: 'settled', name: 'Settled somewhere', on: true, when: { kind: 'settled', minutes: 10, km: 5, match: '' }, ask: '', perDay: 5, ring: true },
  { id: 'heading', name: 'On the way somewhere', on: true, when: { kind: 'heading' }, ask: '', perDay: 5, ring: true },
  { id: 'home', name: 'Back from a day out', on: true, when: { kind: 'home', hours: 5 }, ask: '', perDay: 1, ring: false },
  { id: 'diary', name: 'Before something in the diary', on: true, when: { kind: 'diary', minutes: 90, match: '' }, ask: '', perDay: 3, ring: false },
  { id: 'week', name: 'The week ahead', on: true, when: { kind: 'clock', days: [0], at: '18:00' }, ask: 'What does the week ahead need from me that I have not dealt with yet?', perDay: 1, ring: false },
];
export const isStock = (id: string): boolean => STOCK.some((h) => h.id === id);
export const HABITS_MAX = 24;

export const KIND_LABEL: Record<Kind, string> = {
  settled: 'I settle somewhere', heading: 'I am on the way somewhere', home: 'I get home after time out', diary: 'something in the diary is close', clock: 'it is a set time of the week',
};
export const DAY_NAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'] as const;

// ── Reading one ─────────────────────────────────────────────────────────────

const HHMM = /^([01]\d|2[0-3]):[0-5]\d$/;
const text = (v: unknown, max: number): string => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, max) : '');
const num = (v: unknown, lo: number, hi: number): number | null => (typeof v === 'number' && Number.isFinite(v) && v >= lo && v <= hi ? v : null);

function readWhen(raw: unknown): When | string {
  const w = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  switch (w.kind) {
    case 'settled': {
      const minutes = num(w.minutes, 5, 180), km = num(w.km, 0, 500);
      return minutes === null ? 'Minutes must be from 5 to 180.' : km === null ? 'Distance must be from 0 to 500 km.' : { kind: 'settled', minutes, km, match: text(w.match, 60) };
    }
    case 'heading': return { kind: 'heading' };
    case 'home': {
      const hours = num(w.hours, 1, 72);
      return hours === null ? 'Hours out must be from 1 to 72.' : { kind: 'home', hours };
    }
    case 'diary': {
      const minutes = num(w.minutes, 10, 2_880);
      return minutes === null ? 'Notice must be from 10 minutes to two days.' : { kind: 'diary', minutes, match: text(w.match, 60) };
    }
    case 'clock': {
      const days = Array.isArray(w.days) ? [...new Set(w.days.filter((d): d is number => Number.isInteger(d) && (d as number) >= 0 && (d as number) <= 6))].sort() : [];
      return !days.length ? 'Pick at least one day.' : typeof w.at !== 'string' || !HHMM.test(w.at) ? 'Pick a time.' : { kind: 'clock', days, at: w.at };
    }
    default: return 'Pick when it should happen.';
  }
}

/** One habit, checked. A string is what is wrong with it, to him. */
export function readHabit(raw: unknown): Habit | string {
  const h = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const id = text(h.id, 40);
  if (!/^[a-z0-9-]+$/.test(id)) return 'It has no id.';
  const name = text(h.name, 60);
  if (!name) return 'Give it a name.';
  const when = readWhen(h.when);
  if (typeof when === 'string') return when;
  const stock = STOCK.find((s) => s.id === id);
  if (stock && stock.when.kind !== when.kind) return 'A built-in habit keeps its own moment.';
  // On the way is worked out by the look that knows his usual roads, and it takes no words.
  if (when.kind === 'heading' && !stock) return 'Pick when it should happen.';
  const ask = text(h.ask, 500);
  if (!stock && !ask) return 'Say what it should think about.';
  const perDay = num(h.perDay, 1, 10);
  return perDay === null ? 'Times a day must be from 1 to 10.' : { id, name, on: h.on === true, when, ask, perDay: Math.round(perDay), ring: h.ring === true };
}

/** The built-in ones, as he has left them, and then his own. */
export function readHabits(raw: unknown): Habit[] {
  const kept = (Array.isArray(raw) ? raw : []).map(readHabit).filter((h): h is Habit => typeof h !== 'string');
  return [...STOCK.map((s) => kept.find((h) => h.id === s.id) ?? s), ...kept.filter((h) => !isStock(h.id))].slice(0, HABITS_MAX);
}

const lasts = (minutes: number): string =>
  minutes < 60 ? `${minutes} minutes` : minutes % 60 ? `${Math.floor(minutes / 60)} h ${minutes % 60} min` : minutes === 60 ? 'an hour' : `${minutes / 60} hours`;

/** "When you have been somewhere at least 5 km from home for 10 minutes". */
export function whenWords(w: When): string {
  switch (w.kind) {
    case 'settled': return w.match ? `When you have been at “${w.match}” for ${lasts(w.minutes)}` : `When you have been somewhere${w.km ? ` at least ${w.km} km from home` : ' away from home'} for ${lasts(w.minutes)}`;
    case 'heading': return 'When you are clearly on the way to somewhere you go';
    case 'home': return `When you get home after ${lasts(w.hours * 60)} or more out`;
    case 'diary': return `${lasts(w.minutes).replace(/^a/, 'A')} before ${w.match ? `“${w.match}”` : 'something with a time'} in the diary`;
    case 'clock': return `${w.days.length === 7 ? 'Every day' : `Every ${w.days.map((d) => DAY_NAMES[d]).join(', ').replace(/, ([^,]+)$/, ' and $1')}`} at ${w.at}`;
  }
}

// ── Has the moment come? ────────────────────────────────────────────────────

export interface Fix { ts: Date; lat: number; lon: number; speedKmh: number | null; home: boolean | null }

const STILL_KMH = 7;
/** Moving about inside this is staying put: a town centre, a campus, a beach. */
export const AREA_M = 400;

/**
 * Where he has stayed put for `minutes`, or null. Oldest first. An app goes quiet
 * while its phone is still, so the last word from it may be older than a moment.
 */
export function settledAt(fixes: readonly Fix[], minutes: number, now: Date): { lat: number; lon: number; since: Date } | null {
  const last = fixes.at(-1);
  if (!last || +now - +last.ts > (minutes + 15) * MINUTE || (last.speedKmh ?? 0) >= STILL_KMH) return null;
  let since = last.ts;
  for (let i = fixes.length - 2; i >= 0 && metresBetween(fixes[i].lat, fixes[i].lon, last.lat, last.lon) <= AREA_M; i--) since = fixes[i].ts;
  return +now - +since >= minutes * MINUTE ? { lat: last.lat, lon: last.lon, since } : null;
}

/** Home for a few minutes, and out for `hours` before that. */
export function backHome(fixes: readonly Fix[], hours: number, now: Date): { left: Date; back: Date } | null {
  const said = fixes.filter((f) => f.home !== null);
  let i = said.length - 1;
  if (i < 0 || !said[i].home) return null;
  while (i > 0 && said[i - 1].home) i--;
  // Nothing before it to have come back from.
  if (i === 0) return null;
  const back = said[i].ts;
  const since = +now - +back;
  if (since < 5 * MINUTE || since > 2 * HOUR) return null;
  let j = i - 1;
  while (j > 0 && !said[j - 1].home) j--;
  const left = said[j].ts;
  return +back - +left >= hours * HOUR ? { left, back } : null;
}

/** London's day, weekday and clock. */
export function localNow(now: Date): { day: string; weekday: number; time: string } {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/London', weekday: 'long', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(now).map((x) => [x.type, x.value]));
  return { day: `${p.year}-${p.month}-${p.day}`, weekday: DAY_NAMES.indexOf(p.weekday as (typeof DAY_NAMES)[number]), time: `${p.hour}:${p.minute}` };
}
const minuteOf = (hhmm: string): number => Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3));

/** Its time has come, and not so long ago that it would be odd: the site may have been down. */
export function clockDue(w: Extract<When, { kind: 'clock' }>, now: Date): boolean {
  const { weekday, time } = localNow(now);
  const late = minuteOf(time) - minuteOf(w.at);
  return w.days.includes(weekday) && late >= 0 && late <= 120;
}

// ── What has happened ───────────────────────────────────────────────────────

/** `empty`: the moment came, and nothing he has bore on it, so no model was asked. */
export type Came = 'note' | 'nothing' | 'empty' | 'unread' | 'budget' | 'nowhere';
export const FIRED_WORDS: Record<Came, string> = {
  note: 'Wrote a note', nothing: 'Looked, and had nothing worth saying', empty: 'Nothing of yours bore on it', unread: 'The model did not answer', budget: 'Held back by the day’s limit', nowhere: 'There was nothing to look at just now',
};

export interface Fired {
  habit: string;
  /** The one occasion: a place and a day, a diary entry, a date. */
  key: string;
  at: string;
  came: Came;
  /** What it was about, to him: "Lakeside". Only ever on his own page. */
  about: string;
  things: number;
  rang: boolean;
  noteId?: string;
}

const KEPT = 200;
const TRIES = 2;
const LOOKED = new Set<Came>(['note', 'nothing', 'unread']);
export const isFired = (v: unknown): v is Fired => {
  const f = v as Fired | null;
  return !!f && typeof f === 'object' && typeof f.habit === 'string' && typeof f.key === 'string' && typeof f.at === 'string' && typeof f.came === 'string' && f.came in FIRED_WORDS;
};
export const readFired = (raw: unknown): Fired[] => (Array.isArray(raw) ? raw.filter(isFired).slice(-KEPT) : []);
export const withFired = (list: readonly Fired[], f: Fired): Fired[] => [...list, f].slice(-KEPT);

/** Is this occasion still owed a look? One the model never answered gets a second go. */
export function owed(list: readonly Fired[], h: Pick<Habit, 'id' | 'perDay'>, key: string, now: Date): boolean {
  const mine = list.filter((f) => f.habit === h.id);
  const tried = mine.filter((f) => f.key === key);
  if (tried.some((f) => f.came !== 'unread' && f.came !== 'budget' && f.came !== 'nowhere') || tried.length >= TRIES) return false;
  const { day } = localNow(now);
  return mine.filter((f) => LOOKED.has(f.came) && localNow(new Date(f.at)).day === day).length < h.perDay;
}
