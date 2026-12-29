// How popular a story is, how fast it is moving, and how much it is about him.
//
// PURE, and safe for a client bundle: stories and their readings in, figures out.
//
// `heat` blends standing with freshness, which is right for ordering a list and
// no use for a picture: a new story and a popular one come out the same. These
// are kept apart. Each is 0 to 1 WITHIN A STORY'S OWN WIRE, because a front-page
// Hacker News story gains 10 to 300 points an hour and a Lobsters one 1 to 6
// (both measured 2026-12-28), so no single scale would fit the two.

import type { NewsStory } from './types';

/** One reading of a story: minutes since the epoch, points, comments. */
export type Reading = [minute: number, score: number, comments: number];

/** Readings closer together than this are one reading. */
export const READING_GAP_MIN = 10;
/** Sixteen hours at one every twenty minutes. */
export const READINGS_KEPT = 48;
/** How far back "now" reaches when a speed is worked out. */
export const SPEED_WINDOW_MIN = 180;
/** Less than this between the first reading and the last is not a speed. */
export const SPEED_SPAN_MIN = 20;
/** Readings sent to a page to draw. */
export const DRAWN = 12;

export type Trend = 'rising' | 'steady' | 'cooling';

export interface Pulse {
  /** Standing in its own wire, 0 to 1. Null: that wire counts nothing. */
  popularity: number | null;
  /** Speed against its own wire, 0 to 1. Null as above. */
  velocity: number | null;
  /** Points and comments gained an hour. */
  perHour: number | null;
  /** From readings we took, or only its total over its age. */
  measured: boolean;
  /** Against its own average since it was posted. Null until measured. */
  trend: Trend | null;
  /** Points and comments together, oldest first, for a small chart. */
  line: number[];
}

export const minuteOf = (at: number): number => Math.floor(at / 60_000);
const clamp01 = (n: number): number => Math.max(0, Math.min(1, n));
const round = (n: number, places = 3): number => Number(n.toFixed(places));

/** Stored json, or anything else that was in the column. */
export function readReadings(raw: unknown): Reading[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((r): r is Reading => Array.isArray(r) && r.length === 3 && r.every((n) => typeof n === 'number' && Number.isFinite(n)))
    .sort((a, b) => a[0] - b[0]);
}

const talk = (r: Reading): number => r[1] + r[2];

/** Points and comments an hour, and whether we saw it happen. */
export function speedOf(story: Pick<NewsStory, 'publishedAt' | 'score' | 'commentCount'>, readings: readonly Reading[], now: number): { perHour: number; measured: boolean; trend: Trend | null } {
  const minute = minuteOf(now);
  // Never less than half an hour, or a story a minute old is the fastest there has ever been.
  const age = Math.max(0.5, (now - (Date.parse(story.publishedAt) || now)) / 3_600_000);
  const lifetime = (story.score + story.commentCount) / age;
  const live: Reading = [minute, story.score, story.commentCount];
  const recent = [...readings.filter((r) => r[0] >= minute - SPEED_WINDOW_MIN && r[0] < minute), live];
  const span = live[0] - recent[0][0];
  if (span < SPEED_SPAN_MIN) return { perHour: round(lifetime, 1), measured: false, trend: null };
  const perHour = Math.max(0, (talk(live) - talk(recent[0])) / (span / 60));
  const trend: Trend = perHour >= lifetime * 1.25 ? 'rising' : perHour <= lifetime * 0.5 ? 'cooling' : 'steady';
  return { perHour: round(perHour, 1), measured: true, trend };
}

/** The share of `all` that `value` beats. Alone in its wire, a story is in the middle: there is nothing to beat. */
function standing(value: number, all: readonly number[]): number {
  if (all.length < 2) return 0.5;
  return all.filter((n) => n < value).length / (all.length - 1);
}

/** A story on two front pages is a stronger signal than one on one. */
const ALSO = 0.1;

/** One wire's listing of a story: its own, or one it was merged with. */
interface Listing {
  source: string;
  score: number;
  commentCount: number;
  publishedAt: string;
  readings: readonly Reading[];
}

const NOT_COUNTED: Pulse = { popularity: null, velocity: null, perHour: null, measured: false, trend: null, line: [] };

/**
 * Every story's pulse, by its key. `readings` may be missing any of them.
 *
 * A wire that counts neither points nor comments (GOV.UK, ONS, Pinkbike) gives
 * null, not nought and not its freshness: the page says it is not counted. One
 * of its stories that Hacker News carries too is read off Hacker News.
 */
export function pulses(stories: readonly NewsStory[], readings: Readonly<Record<string, readonly Reading[]>>, now = Date.now()): Record<string, Pulse> {
  const listings = stories.map((s): Listing[] => [
    { source: s.source, score: s.own?.score ?? s.score, commentCount: s.own?.commentCount ?? s.commentCount, publishedAt: s.publishedAt, readings: readings[s.key] ?? [] },
    ...s.alsoOn.map((a) => ({ source: a.source, score: a.score, commentCount: a.commentCount, publishedAt: s.publishedAt, readings: [] })),
  ]);
  const wires = new Map<string, { totals: number[]; rates: number[] }>();
  for (const l of listings.flat()) {
    const wire = wires.get(l.source) ?? { totals: [], rates: [] };
    wire.totals.push(l.score + l.commentCount);
    wire.rates.push(speedOf(l, l.readings, now).perHour);
    wires.set(l.source, wire);
  }

  return Object.fromEntries(
    stories.map((s, i) => {
      const read = listings[i].flatMap((l) => {
        const wire = wires.get(l.source)!;
        const total = l.score + l.commentCount;
        if (!wire.totals.some((n) => n > 0)) return [];
        const speed = speedOf(l, l.readings, now);
        return [{ l, total, speed, popularity: standing(total, wire.totals), velocity: standing(speed.perHour, wire.rates) }];
      });
      if (!read.length) return [s.key, NOT_COUNTED];
      // Its own wire's speed where there is one: those are the readings we took.
      const [own] = read;
      return [s.key, {
        popularity: round(clamp01(Math.max(...read.map((r) => r.popularity)) + ALSO * s.alsoOn.length)),
        velocity: round(own.velocity),
        ...own.speed,
        line: lineOf(own.l.readings, own.total, now),
      }];
    }),
  );
}

/** The last few readings and where it stands now. One reading is not a line. */
function lineOf(readings: readonly Reading[], total: number, now: number): number[] {
  const past = readings.filter((r) => r[0] < minuteOf(now)).slice(-(DRAWN - 1)).map(talk);
  return past.length ? [...past, total] : [];
}

/** How much a story matters to everybody, 0 to 1: what the brief is written from. */
export function significance(p: Pulse | undefined, alsoOn: number): number {
  if (!p || p.popularity === null) return 0;
  return round(clamp01(0.55 * p.popularity + 0.35 * (p.velocity ?? 0) + (alsoOn ? ALSO : 0)));
}
