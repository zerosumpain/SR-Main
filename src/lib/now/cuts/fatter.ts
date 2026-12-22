/**
 * How the pipe that turns into the page gets fat. The cut (./models) and the
 * pipes and wheels it takes with it ($lib/now/pipes) both read this, so nothing
 * comes away from anything else. All in the view's own lengths.
 */
import { track } from '../pipes';
import { lerp, smooth, span, type Mark, type Pt } from './cut';

export interface Fat {
  /** How far the whole works has moved, all of it together. */
  by: Pt;
  /** What the pipe has put on. The lanes inside its bends are that much further down and to the right. */
  more: number;
  wide: number;
  /** Its middle lines: down here, along there, and down again as far as the foot. */
  x: number;
  y: number;
  end: number;
  foot: number;
  /** The top of it, above the window or on its way there. */
  top: number;
  /** How round its first bend is on the inside and the outside, and its last one on the outside and the inside. */
  first: Pt;
  last: Pt;
}
/** The works stands still until the words have gone. */
const MOVES = 0.12;
/** How much of its own roundness an outside bend has to be past a corner for the corner to be covered. */
const PAST = 0.3;

export function fatten(m: Mark, view: { w: number; h: number }, p: number): Fat {
  const [[x0, top], [, y0], [end0], [, foot0]] = m.lines![0];
  const [a, b] = [(m.spots?.[0]?.w ?? 0) / 2, (m.spots?.[1]?.w ?? 0) / 2];
  const half = m.w / 2;
  const tight = Math.max(0, a - half);
  // The last bend is what is still in the window at the end, so it has to be as round as there is room for.
  const room = Math.max(b + half, Math.min(x0 - end0 - tight, Math.max(view.w, view.h) * 0.5));
  const round = Math.min(lerp(b + half, room, smooth(span(p, 0.03, 0.55))), Math.max(0, x0 - end0 - tight));
  // One with no room to be very round goes by the side, and its first bend is what stays instead.
  const stub = room < view.w * 0.3;
  const past = -room * PAST - 8;
  const across = stub ? Math.min(past, tight * 0.7 - (x0 - end0)) : past;
  // In an upright window it has further to go down than across, so it has to be across in good time.
  const wide = lerp(m.w, view.w * (view.h > view.w ? 1.4 : 1) - across + 24, span(p, 0.01, 0.95) ** 1.2);
  const more = wide - m.w;
  // Its outer corner comes to the middle of the window first, wherever it was, and leaves by the top left corner.
  const t = span(p, MOVES, 0.93);
  const go = (from: number, via: number, away: number) => (1 - t) ** 2 * from + 2 * t * (1 - t) * via + t * t * away;
  const [left, high] = [go(end0 - half, view.w * (stub ? 0.3 : 0.4), across), go(y0 - half, view.h * 0.6, stub ? -8 : past)];
  const by: Pt = [left - end0 + half, high - y0 + half];
  const small = Math.max(0, b - half);
  const foot = Math.max(lerp(foot0, view.h * 1.4, span(p, 0.04, 0.66) ** 1.3), high + wide + small, high + round);
  return {
    by, more, wide, foot,
    x: x0 + by[0] + more / 2,
    y: y0 + by[1] + more / 2,
    end: end0 + by[0] + more / 2,
    // As far up as the other pipes go ($lib/now/pipes).
    top: top - more * 3 - Math.max(0, by[1]) * 1.5,
    first: [tight, a + half],
    last: [round, small],
  };
}

/** A line all the way along inside it: `u` 0 is its top left side, 1 its other side and a half its middle. */
export function inside(f: Fat, u: number, top = f.top): ReturnType<typeof track> {
  const d = (u - 0.5) * f.wide;
  return track([[f.x + d, top], [f.x + d, f.y + d], [f.end + d, f.y + d], [f.end + d, f.foot]], [lerp(...f.first, u), lerp(...f.last, u)]);
}
/** Its two sides, as one shape. */
export const outline = (f: Fat): Pt[] => [...inside(f, 0).pts, ...inside(f, 1).pts.reverse()];
