// src/lib/brain/ambitions.ts
//
// The rules of an ambition: his sentence, the ground it is drawn on, what its
// line says, and what silence does to it. PURE: `ambitions.server.ts` keeps it.

import { roundUpDay } from '$lib/daydream/act/loops';
import { MAX_ACTIVE, GROUNDS, type AmbitionAsk, type AmbitionState, type AmbitionUnder, type AmbitionView, type Ground, type Standing } from './types';

/** An ask, and who answered it: only his own answers count as something he said. */
export type Ask = AmbitionAsk & { by?: 'him' | 'jkai' };

/** `under` as it is kept: the view's fields, and what only this side reads. */
export interface Under extends AmbitionUnder {
  asks?: Ask[];
  /** When he last did something for it. Silence is counted from here. */
  touchedAt?: string;
  /** He set the outside question himself, so no look words it again. */
  outsideHis?: boolean;
  /** When the web was last read for it. Until it has been, a look goes there whatever its side. */
  webAt?: string;
  /** What he said about it in chat, as jkai noted it. */
  noted?: string[];
}

export interface Ambition {
  id: string;
  words: string;
  state: AmbitionState;
  ground: Ground;
  under: Under;
  may: Standing[];
  conversationId: string | null;
  everyHours: number;
  lastLookAt: Date | null;
  nextLookAt: Date | null;
  createdAt: Date;
  endedAt: Date | null;
}

export const WORDS_MAX = 500;
/** The two questions code asks, by their own ids. */
export const DONE_ASK = { id: 'done', text: 'You’ve reached it. Is this one done?' } as const;
export const STILL_ASK = { id: 'still', text: 'Do you still want this?' } as const;
/** It rested because he had gone quiet, and he has not said whether he still wants it. What runs for it goes on until he does. */
export const restedItself = (a: { state: string; under: { asks?: ReadonlyArray<{ id: string; state: string }> } }): boolean =>
  a.state === 'resting' && !!a.under.asks?.some((q) => q.id === STILL_ASK.id && q.state === 'him');
/** Yes to this many of the same thing, none taken back, and it asks whether to go on asking. Asked once. */
export const ASK_AFTER = 3;
export const mayAsk = (s: Standing) => ({ id: `may:${s.id}`, text: `You have said yes to this ${ASK_AFTER} times: ${s.label.toLowerCase()}. Shall I do it for this one without asking, ${s.perDay} a day at most?` });
/** The standing a question is about, or null. */
export const standingAsked = (askId: string): string | null => (askId.startsWith('may:') ? askId.slice(4) : null);
/** Asked by code, and only ever answered by him: no look or chat closes one. */
export const onlyHe = (askId: string): boolean => askId === DONE_ASK.id || askId === STILL_ASK.id || standingAsked(askId) !== null;

const ANYTHING = { any: true } as const;
/**
 * What he can let jkai do for an ambition without asking, each off until he turns
 * it on. Only what can be taken back and looked at afterwards, and only the
 * arguments named here: a diary entry with anybody invited is never one of them.
 */
export const STANDARD_MAY: readonly Standing[] = [
  {
    id: 'diary',
    label: 'Put things in the diary',
    tool: 'apple_calendar_create',
    limits: { calendar: ANYTHING, title: ANYTHING, start: ANYTHING, end: ANYTHING, allDayStart: ANYTHING, allDayEnd: ANYTHING, location: ANYTHING, notes: ANYTHING },
    on: false,
    perDay: 2,
  },
];
/** What is kept, and then any he has never touched. */
export const withStandard = (kept: readonly Standing[]): Standing[] => [...kept, ...STANDARD_MAY.filter((s) => !kept.some((k) => k.id === s.id))];

/** Two of what it did on a standing yes taken back turns that off. */
export const UNDONE_TOO_OFTEN = 2;

/** A refusal in words for him, with the status a route answers. */
export class AmbitionError extends Error {
  constructor(
    message: string,
    readonly status: 400 | 404 | 409 = 400,
  ) {
    super(message);
  }
}

/** His sentence as it is kept: only the ends trimmed, and nothing else, ever. */
export function keptWords(raw: string): string {
  const words = raw.trim();
  if (!words) throw new AmbitionError('Say what it is.');
  if (words.length > WORDS_MAX) throw new AmbitionError('That is too long for one ambition. Say it in fewer words.');
  return words;
}

export const fullWords = (active: readonly string[]): string =>
  `Five is the most at once. Rest one first.\n${active.map((w) => `• ${w}`).join('\n')}`;

export function assertRoom(active: readonly string[]): void {
  if (active.length >= MAX_ACTIVE) throw new AmbitionError(fullWords(active), 409);
}

/** The next ground nobody is drawn on: not an active or resting one if there is one, else not an active one. */
export function nextGround(held: ReadonlyArray<{ ground: string; state: string }>): Ground {
  const taken = (states: string[]) => new Set(held.filter((a) => states.includes(a.state)).map((a) => a.ground));
  const kept = taken(['active', 'resting']);
  const busy = taken(['active']);
  return GROUNDS.find((g) => !kept.has(g)) ?? GROUNDS.find((g) => !busy.has(g)) ?? GROUNDS[held.length % GROUNDS.length];
}

/** Words for a message he wrote holding exactly these, and not only as part of a longer word. */
export function saidIn(message: string, words: string): boolean {
  if (words.length < 8 || !/\s/.test(words)) return false;
  const letter = /[\p{L}\p{N}]/u;
  for (let at = message.indexOf(words); at >= 0; at = message.indexOf(words, at + 1)) {
    if (!letter.test(message[at - 1] ?? '') && !letter.test(message[at + words.length] ?? '')) return true;
  }
  return false;
}

export const saysYes = (text: string): boolean => /^\s*(yes|yep|yeah|yup|done|it is|finished)\b/i.test(text);
export const saysNo = (text: string): boolean => /^\s*(no|nope|nah|not|drop|stop|leave)\b/i.test(text);

// ── Silence and the rhythm ──────────────────────────────────────────────────

export const BASE_HOURS = 24;
export const SLOWEST_HOURS = 168;
export const SOONEST_HOURS = 6;
const LEFT_ALONE_MS = 7 * 86_400_000;
export const SLOWER_AT = 2;
export const REST_AT = 4;

/**
 * How many Sunday round-ups with something in them have been left alone: what was
 * told or asked for one counts once however much there was, since that is when he
 * hears it. Each has to be more than a week old, and newer than the last thing he
 * did for it. `told` is when each thing was.
 */
export function leftAlone(told: ReadonlyArray<string | Date>, touchedAt: string | undefined, now: Date): number {
  const since = touchedAt ? Date.parse(touchedAt) : 0;
  const old = told.map((t) => new Date(t)).filter((t) => t.getTime() > since && t.getTime() <= now.getTime() - LEFT_ALONE_MS);
  return new Set(old.map(roundUpDay)).size;
}

/** Two left alone slows it to half, four rests it. */
export function rhythm(ignored: number): { everyHours: number; rest: boolean } {
  return { everyHours: Math.min(SLOWEST_HOURS, ignored >= SLOWER_AT ? BASE_HOURS * 2 : BASE_HOURS), rest: ignored >= REST_AT };
}

/** When to look again. A look may ask for sooner or later, never sooner than silence allows. */
export function nextLook(now: Date, o: { asked?: number | null; ignored: number }): Date {
  const { everyHours } = rhythm(o.ignored);
  let hours = o.asked ? Math.min(SLOWEST_HOURS, Math.max(SOONEST_HOURS, o.asked)) : everyHours;
  if (o.ignored >= SLOWER_AT) hours = Math.max(hours, everyHours);
  return new Date(now.getTime() + hours * 3_600_000);
}

// ── What is said of it ──────────────────────────────────────────────────────

/** Asks that are on the one list: an active one's, and a resting one's only when jkai rested it and asked. */
export function asksForHim(a: Pick<Ambition, 'state' | 'under'>): Ask[] {
  return (a.under.asks ?? []).filter((q) => q.state === 'him' && (a.state === 'active' || (a.state === 'resting' && q.id === STILL_ASK.id)));
}

const london = (d: Date, o: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/London', ...o }).format(d);
const londonDate = (d: Date) => london(d, { year: 'numeric', month: '2-digit', day: '2-digit' });

/** What a plan of its own says about it: at work, waiting for a yes, or waiting for an answer in words. */
export interface Going {
  working?: boolean;
  offered?: boolean;
  asked?: boolean;
}

export function lineOf(a: Ambition, now: Date, o: Going = {}): string {
  if (o.working) return 'Working now';
  if (asksForHim(a).length || o.asked) return 'Needs your answer';
  if (a.state === 'resting') return 'Resting';
  if (a.state === 'met') return 'Met';
  if (a.state === 'dropped') return 'Dropped';
  if (o.offered) return 'Needs your yes';
  if (!a.nextLookAt || a.nextLookAt <= now) return 'Looking soon';
  const day = londonDate(a.nextLookAt);
  if (day === londonDate(now)) return Number(london(a.nextLookAt, { hour: '2-digit', hourCycle: 'h23' })) >= 18 ? 'Next look tonight' : 'Next look today';
  if (day === londonDate(new Date(now.getTime() + 86_400_000))) return 'Next look tomorrow';
  return `Next look on ${london(a.nextLookAt, { weekday: 'long' })}`;
}

export function viewOf(a: Ambition, now: Date, o: Going = {}): AmbitionView {
  const { touchedAt: _touched, outsideHis: _his, webAt: _web, noted: _noted, asks, ...under } = a.under;
  return {
    id: a.id,
    words: a.words,
    state: a.state,
    ground: a.ground,
    under: { ...under, ...(asks ? { asks: asks.map(({ by: _by, ...q }) => q) } : {}) },
    may: a.may,
    line: lineOf(a, now, o),
    saidAt: a.createdAt.toISOString(),
    lastLookAt: a.lastLookAt?.toISOString() ?? null,
    nextLookAt: a.state === 'active' ? (a.nextLookAt?.toISOString() ?? null) : null,
  };
}

/** The first sentence, short. */
const gist = (text: string | undefined, max = 140): string => {
  const first = (text ?? '').split(/(?<=[.?!])\s/)[0].trim();
  return first.length > max ? `${first.slice(0, max - 1).trimEnd()}…` : first;
};

/** One line each, for any private prompt. '' when there are none. */
export function linesOf(all: readonly Ambition[]): string {
  return all
    .filter((a) => a.state === 'active')
    .map((a) => {
      const stands = gist(a.under.now) || 'Not looked at yet.';
      return `[${a.id}] “${a.words}” Where it stands: ${stands}${a.under.limits ? ` Limits: ${a.under.limits}` : ''}`;
    })
    .join('\n');
}
