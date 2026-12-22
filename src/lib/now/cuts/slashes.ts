/**
 * The view cut up into slanting slats, the way the marks on the calls poster
 * lie. The clip of the cut and the painting of the marks both read this, so a
 * mark always lands on a slat and a slat opens under its marks.
 */
import { clamp, noise } from '../maths';
import { polys, smooth, span, type Pt, type Shape } from './cut';

export interface Slat {
  /** Its middle. */
  x: number;
  y: number;
  /** When it goes, 0 first and 1 last. */
  late: number;
  /** Which row it is in. The marks slide along their row. */
  row: number;
}
export interface Slats {
  all: Slat[];
  long: number;
  fat: number;
}
/** Every slat lies this way: up to the right, as the marks do. */
export const SLANT = -Math.PI / 4;
const S = Math.SQRT1_2;

/** Asked for twice a frame, by the clip and by the painting, and the same until the window changes. */
let last: { w: number; h: number; slats: Slats } | null = null;
export function slatsFor({ w, h }: { w: number; h: number }): Slats {
  if (last?.w !== w || last.h !== h) last = { w, h, slats: cutUp({ w, h }) };
  return last.slats;
}
function cutUp(view: { w: number; h: number }): Slats {
  const fat = Math.min(66, Math.max(34, Math.sqrt(view.w * view.h) / 16));
  const long = fat * 3.6;
  const all: Slat[] = [];
  const far = view.w + view.h;
  const pad = (long + fat) * S * 0.5;
  // Rows run up to the right; `v` goes down across them. Like bricks, each row starts half a slat along.
  const rows = Math.ceil((far * S) / fat) + 2;
  const along = Math.ceil((far * S) / long) + 2;
  for (let r = -1; r < rows; r++)
    for (let c = -along; c <= along; c++) {
      const u = (c + (r % 2 ? 0.5 : 0)) * long;
      const v = (r + 0.5) * fat;
      const x = (u + v) * S;
      const y = (v - u) * S;
      if (x < -pad || y < -pad || x > view.w + pad || y > view.h + pad) continue;
      // The first few rows only cross a corner of the view, so they go together, or nothing would be seen to begin.
      all.push({ x, y, row: r, late: clamp((v / (far * S) - 0.12) * 0.97 + noise(r * 91 + c, 4) * 0.08) });
    }
  return { all, long, fat };
}

/** The last slat starts this far in; and how long its marks take to get there, and it to open. */
const START = 0.5;
const FLY = 0.14;
const OPEN = 0.34;
/** How far a slat's marks have flown, and how far it has opened, at `p` of the cut. */
export const flown = (p: number, late: number): number => smooth(span(p, late * START, late * START + FLY));
export const opened = (p: number, late: number): number => smooth(span(p, late * START + FLY - 0.02, late * START + FLY - 0.02 + OPEN));
/** The hole in a slat. When there is little left between it and its neighbours it meets them at once: left to close slowly, that would be a scratch across the view. */
export const holeOf = (q: number, s: Slats): { long: number; fat: number } => {
  const meet = (v: number, all: number) => (v > all - 14 ? all + 6 : v);
  return { long: meet(s.long * (0.55 + q * 1.2), s.long), fat: meet(s.fat * q * 1.3, s.fat) };
};

/** The holes, as one shape. */
export function holes(p: number, view: { w: number; h: number }): Shape {
  const s = slatsFor(view);
  // Rows that are wholly open, from the corner on, are one hole and not twenty.
  let first = Infinity;
  for (const slat of s.all) {
    const hole = holeOf(opened(p, slat.late), s);
    if (slat.row < first && !(hole.fat > s.fat && hole.long > s.long)) first = slat.row;
  }
  const list: Pt[][] = [];
  if (first > 0) {
    // The corner under a slanting line, `d` along the top and down the side.
    const d = Math.min(first, 1e3) * s.fat * Math.SQRT2;
    list.push([[-4, -4], [d + 4, -4], [-4, d + 4]]);
  }
  for (const slat of s.all) {
    if (slat.row < first - 1) continue;
    const q = opened(p, slat.late);
    if (q <= 0) continue;
    const { long, fat } = holeOf(q, s);
    const at = (a: number, b: number): Pt => [slat.x + (a * long + b * fat) * 0.5 * S, slat.y + (b * fat - a * long) * 0.5 * S];
    list.push([at(-1, -1), at(1, -1), at(1, 1), at(-1, 1)]);
  }
  return polys(list);
}
