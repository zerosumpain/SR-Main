/**
 * The cloth as a curtain. The cut (./cloth) opens the gap and the painting
 * ($lib/now/cloth) pushes the threads out of it, so both read this and a thread
 * always lies along the edge of the hole. Lengths are the view's: `along` the
 * rail, and `away` from it. On a phone the rail is upright, so they change places.
 */
import { lerp } from '../maths';
import { smooth, span, type Box, type Pt } from './cut';

/** How tightly threads bunch once they are pushed, against how they hang. */
export const BUNCH = 0.42;
const START = 0.04;
/** From here the rail goes up. The words it goes through are on the poster until then. */
export const LIFTS = 0.1;
const END = 0.96;
/** Whoever parts it takes hold half way down: the rail and the foot follow later. */
const LATE = { rail: 0.17, foot: 0.08 } as const;

export interface Curtain {
  /** Where along the rail it parts. */
  seam: number;
  /** Where the rail is. It goes up and out of the view, and the threads stretch after it. */
  rail: number;
  stretch: number;
  /** Half the gap at a distance across the view. */
  half: (away: number) => number;
}
export function curtain(p: number, cloth: Box, view: { w: number; h: number }, side: boolean): Curtain {
  const [wide, long] = side ? [view.h, view.w] : [view.w, view.h];
  const [begin, deep] = side ? [cloth.x, cloth.w] : [cloth.y, cloth.h];
  // Sideways it parts in the middle of what can be seen; upright, where the next poster's two colours meet.
  const seam = side ? Math.min(wide * 0.6, Math.max(wide * 0.4, cloth.y + cloth.h / 2)) : wide / 2;
  const most = Math.max(seam, wide - seam) + 6;
  const rail = lerp(begin, Math.min(begin, -12), smooth(span(p, LIFTS, 0.36)));
  return {
    seam,
    rail,
    stretch: (begin + deep - rail) / Math.max(1, deep),
    half: (away) => {
      const f = away / long - 0.5;
      const late = f < 0 ? LATE.rail * Math.min(1, 4 * f * f) : LATE.foot * Math.min(1, 4 * f * f);
      return most * span(p, START + late, END - LATE.rail + late) ** 1.1;
    },
  };
}
/** Where a thread that hung at `along` is now. It stays put until the bunch gets to it. */
export function pushed(c: Curtain, along: number, away: number): number {
  const d = along - c.seam;
  const half = c.half(away);
  if (!half) return along;
  const to = Math.max(Math.abs(d), half + Math.abs(d) * BUNCH);
  return c.seam + (d < 0 ? -to : to);
}
/** The gap, just under the first threads on either side. */
export function gap(c: Curtain, view: { w: number; h: number }, side: boolean): Pt[] {
  const long = side ? view.w : view.h;
  const top = Math.max(0, c.rail);
  const edge = (way: 1 | -1): Pt[] =>
    Array.from({ length: 15 }, (_, i) => {
      const away = lerp(top, long, i / 14);
      const half = c.half(away);
      const along = c.seam + way * (half && half + 2);
      return side ? [away, along] : [along, away];
    });
  return [...edge(-1), ...edge(1).reverse()];
}
