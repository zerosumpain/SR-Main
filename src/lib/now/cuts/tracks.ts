/**
 * Where everything is along the scroll. A poster stands still while the one
 * before opens on to it and for a moment after, scrolls through if it is
 * taller than the view, rests, and stands still again while it is cut away.
 * Sums only: the page is measured and moved in ../stack.ts.
 */
import { clamp } from '../maths';

/** How a page moves under the hand. The scrolling itself is always the browser's: this is only how much of it everything takes. */
export interface Pace {
  /** How long a cut is, in windows of scrolling. `Cut.length` is a share of it. */
  length: number;
  /**
   * How long a poster stands before it moves at all, and how long it rests once
   * it has been scrolled through, in windows. A turn of the wheel is no longer
   * on a big screen, so a window counts as no more than MOST pixels here.
   */
  head: number;
  foot: number;
  /** Slows down as the next poster arrives (`landing`). */
  soft: boolean;
  /** How keenly what is drawn follows the scroll, and the most cuts it runs in a second (./glide). */
  keen: number;
  top: number;
}
/** What a page gets unless it asks, and what a finger always gets: a swipe is a long way already. */
export const STEADY: Pace = { length: 1.3, head: 0.5, foot: 1, soft: false, keen: 15, top: 2.4 };
/**
 * The front page under a trackpad or a mouse: a longer cut than the usual one, with a soft landing, and a shorter rest.
 * It was 3.8 windows a cut and three of rest, some sixty clicks of a wheel to a poster, and John found it slow (2026-12-24).
 * This is about 22. `top` goes up as `length` comes down.
 */
export const SLOW: Pace = { length: 1.6, head: 0.35, foot: 0.65, soft: true, keen: 11, top: 2 };
const MOST = 800;
/** The first poster lets go sooner, whatever the pace. Somebody's first scroll has to do something. */
export const FIRST = 0.5;
const standFor = (share: number, view: number): number => Math.round(share * Math.min(view, MOST));

export interface Stop {
  /** The scroll position at which the poster is all there, its top under the site bar. */
  at: number;
  head: number;
  /** How much taller than the view it is. */
  over: number;
  foot: number;
  /** The length of the cut out of it. Nought for the last one. */
  cut: number;
}
export function layStops(top: number, view: number, heights: readonly number[], lengths: readonly number[], pace: Pace = STEADY): Stop[] {
  let at = top;
  return heights.map((h, i) => {
    const last = i === heights.length - 1;
    const over = Math.max(0, h - view);
    // Nothing opens on to the first one, so there is nothing for it to wait for.
    const s = { at, head: i ? standFor(pace.head, view) : 0, over, foot: last ? 0 : standFor(i ? pace.foot : FIRST, view), cut: last ? 0 : Math.round(pace.length * (lengths[i] ?? 1) * view) };
    at = leaves(s) + s.cut;
    return s;
  });
}
/** Where a poster has been scrolled to its foot, and where the cut out of it begins. */
export const foots = (s: Stop): number => s.at + s.head + s.over;
export const leaves = (s: Stop): number => foots(s) + s.foot;

/**
 * The scroll positions between which a poster stands still by itself. Far wider
 * than the cuts need. The browser scrolls without waiting for this page's
 * script, so whatever is on the screen has to be able to stay there, alone,
 * until the script has caught up, and on a busy computer that can be half a
 * second. And what is drawn lags the scroll on purpose (./glide), so two posters
 * must stand still for a while after their cut is past.
 */
export const holdsFrom = (i: number, stops: readonly Stop[]): number => (i > 1 ? Math.max(stops[0].at, stops[i - 2].at - (stops[i - 3]?.cut ?? 0)) : (stops[0]?.at ?? 0));
export const holdsTo = (i: number, stops: readonly Stop[]): number => {
  const end = foots(stops[stops.length - 1]);
  return i === stops.length - 1 ? end : Math.min(end, stops[i + 3]?.at ?? end);
};
/** The lengths Posters.svelte lays a track out with. */
export interface Boxes {
  /** Standing still before it scrolls, and after. */
  before: number;
  after: number;
  /** Where in the track its address is. */
  mark: number;
  /** How far the next track lies back over this one. */
  pull: number;
}
export const boxesFor = (stops: readonly Stop[], view: number): Boxes[] =>
  stops.map((s, i) => {
    const [from, to] = [holdsFrom(i, stops), holdsTo(i, stops)];
    return { before: s.at + s.head - from, after: to - foots(s), mark: s.at - from, pull: i === stops.length - 1 ? 0 : holdsFrom(i + 1, stops) - to - view };
  });
/** Where the browser has the top of a poster, from the top of the view, before anything is done to it. */
export function topOf(i: number, y: number, stops: readonly Stop[]): number {
  const s = stops[i];
  const from = holdsFrom(i, stops);
  if (y < from) return from - y;
  return -clamp(y - s.at - s.head, 0, s.over) - Math.max(0, y - holdsTo(i, stops));
}

/** The poster being looked at or left, and how far the cut out of it has got. */
export interface Where {
  i: number;
  p: number;
}
export function whereAt(y: number, stops: readonly Stop[]): Where {
  let i = 0;
  while (i < stops.length - 1 && y + 1 >= stops[i + 1].at) i++;
  const s = stops[i];
  if (!s?.cut) return { i, p: 0 };
  const p = clamp((y - leaves(s)) / s.cut);
  return { i, p: p < 0.002 ? 0 : p > 0.998 ? 1 : p };
}

/** Where in a cut it begins to slow down, and the share of its speed it has left as it lands. */
const EASES = 0.65;
const LANDS = 0.25;
/** How far a cut is drawn when the scroll is `p` of the way through it: at one speed, and then slower and slower until the next poster is there. */
export function landing(p: number): number {
  const all = EASES + ((1 - EASES) * (1 + LANDS)) / 2;
  const t = Math.max(0, p - EASES);
  return p >= 1 ? 1 : (p - ((1 - LANDS) * t * t) / (2 * (1 - EASES))) / all;
}

/** A place in a poster that still means something when the page has changed shape. */
export interface Place {
  i: number;
  /** How far through standing at its top, 0 to 1. */
  head: number;
  /** How far down it, in pixels. Below nought on the plain page, if its top is not yet at the top. */
  down: number;
  /** How far through its rest, 0 to 1. */
  foot: number;
  p: number;
  /** Past the end of the last poster. */
  past: number;
}
export const topPlace = (i: number): Place => ({ i, head: 0, down: 0, foot: 0, p: 0, past: 0 });
/** Null above the first poster: whatever is up there is not ours to move. */
export function placeAt(y: number, stops: readonly Stop[]): Place | null {
  if (!stops.length || y < stops[0].at - 1) return null;
  const { i, p } = whereAt(y, stops);
  const s = stops[i];
  return {
    i,
    head: s.head ? clamp((y - s.at) / s.head) : 1,
    down: clamp(y - s.at - s.head, 0, s.over),
    foot: s.foot ? clamp((y - foots(s)) / s.foot) : 0,
    p,
    past: i === stops.length - 1 ? Math.max(0, y - foots(s)) : 0,
  };
}
export function yOf(at: Place, stops: readonly Stop[]): number {
  const s = stops[Math.min(at.i, stops.length - 1)];
  if (at.p) return leaves(s) + at.p * s.cut;
  const down = clamp(at.down, 0, s.over);
  // It has grown under somebody reading the end of it ("As a table"): they stay at the same line, not at the new end.
  const grown = s.over > at.down + 1;
  return s.at + at.head * s.head + down + (grown ? 0 : at.foot * s.foot) + at.past;
}

/** The same for the plain page, where the posters simply follow each other. `tops` are scroll positions, as `Stop.at` is. */
export function plainPlace(y: number, tops: readonly number[], view: number): Place | null {
  if (!tops.length || y < tops[0] - 1) return null;
  // The one across the upper middle of the window is the one being read.
  const line = y + view * 0.4;
  let i = 0;
  while (i < tops.length - 1 && line >= tops[i + 1]) i++;
  const down = y - tops[i];
  return { ...topPlace(i), head: down > 0 ? 1 : 0, down };
}
/** Where to put the plain page to go on reading: in the middle of a cut, at the poster that has more of the window. */
export function plainY(at: Place, tops: readonly number[]): number {
  const i = Math.min(at.i, tops.length - 1);
  return at.p >= 0.5 && i < tops.length - 1 ? tops[i + 1] : tops[i] + at.down + at.past;
}

/** Shows something `inside` pixels down a poster: the poster at rest, and scrolled as far as it needs. */
export function showInside(s: Stop, inside: number, view: number): number {
  const down = clamp(inside - view * 0.4, 0, s.over);
  return down ? s.at + s.head + down : s.at;
}
