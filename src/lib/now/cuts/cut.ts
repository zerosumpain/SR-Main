/**
 * A cut between two posters. Something in the poster being left opens (or
 * closes) until the next one is all there is to see, driven by the scroll and
 * by nothing else.
 *
 * A cut is a plain function in a file of its own beside this one, listed in
 * ./index.ts under the id of the poster that is LEFT. It is given how far it
 * has got and where things are, and says how both posters look at that moment.
 * It keeps nothing between calls, so it runs backwards by itself and can be
 * tested without a browser.
 *
 * All lengths are pixels from the top left of the view: the window without
 * the site bar.
 *
 * How a poster takes part:
 *   data-cut-from   on the thing the cut grows out of, in the poster being left
 *   data-cut-to     on the thing it turns into, in the one arriving
 *                   Give it a value to have several: data-cut-from="ink" is `marks.ink`
 *   data-cut-part="name"   on anything a cut moves by itself (`Look.parts`)
 *   data-cut-keep   on words that are part of the drawing, and must not fade
 * A mark may go round a <Drawing>. If its painting has a `mark`, the mark is what
 * that says (a dot at the end of a line) and not the whole drawing. A painting
 * that changes during a cut says `cuts: true` and reads `m.into` and `m.out`.
 *
 * Words look after themselves: those of the poster being left are gone before
 * a shape gets to them, and the next one's come in at the end, each block once
 * the edge is past it (WORDS and ./clear). What is cut in the middle is only
 * ever drawing.
 */
import type { Palette } from '../palette';
import { clamp, lerp } from '../maths';

export interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}
export type Pt = readonly [number, number];
/** Where a marked thing is, and as much of its shape as its painting cares to say. */
export interface Mark extends Box {
  /** Several of the same: the columns of a chart, the holes in a label. */
  spots?: readonly Box[];
  /** Its own outlines or centre lines: a torn edge, a ridge, a pipe with its bend. */
  lines?: readonly (readonly Pt[])[];
  /** What stands on each of those lines: the huts on a hill. Where its foot is, and its size as `w`. */
  on?: readonly (readonly Box[])[];
}
export interface Scene {
  view: { w: number; h: number };
  /** The phone layout (820px and below). */
  small: boolean;
  /** The night theme. The page's two own grounds change places by day; the marks on them do not. */
  dark: boolean;
  /** The marked thing in the poster being left, or a point (`w` and `h` 0) at the cut's own `at`. The first one, if there are several. */
  from: Mark;
  /** The marked thing in the poster arriving, where it will be once it is there. Null if it has none. */
  to: Mark | null;
  /** Every mark that has a name, in either poster. One that is not on the page today is not here. */
  marks: Readonly<Record<string, Mark>>;
}
/** What can be seen of the poster on top. Make one with `circle`, `box` or `polys`. */
export type Shape = 'all' | 'nothing' | { x: number; y: number; r: number } | { polys: readonly (readonly Pt[])[]; /** Where two overlap is a hole. */ odd?: boolean };
export interface Look {
  /** Clipped parts of a poster take no clicks. */
  clip: Shape;
  /** Where nothing is drawn over the next poster any more, if that is less than can be seen of it. Its words wait for this. */
  clear?: Shape;
  /**
   * Nothing of the next poster is to be seen yet but its ground. Then the opening is painted in that colour, on the
   * sheet and under all that is drawn there, and there is no clip to work out. Only for a cut with 'next' on top.
   */
  plain?: boolean;
  /**
   * There is nothing left of the poster being left but its ground, and `over` paints as much of that as is still to
   * be seen. So nothing is clipped: under the sheet the next poster is simply there, all of it.
   */
  painted?: boolean;
  /** Marked parts of either poster, by name. `transform` turns about the part's own middle. */
  parts?: Record<string, { transform?: string; opacity?: number }>;
  /**
   * Draws a marked drawing on a sheet over the whole view, above both posters, so
   * that it can leave its box: its middle at x, y and `k` times its size. It is drawn
   * at that size, not blown up. The marked element itself is hidden meanwhile, and the
   * painting gets the view's box, in its own lengths, as `m.sheet`. `of` is the mark's
   * name; without it, the thing the cut grows from.
   */
  lift?: { x: number; y: number; k: number; /** How far round it has turned. */ turn?: number; of?: string };
  /** Draws anything at all on that same sheet, after what is lifted: a disc on its way from one poster to the next. Both posters' colours are there. */
  over?: (x: CanvasRenderingContext2D, c: { from: Palette; to: Palette }) => void;
}
/** When the words go and when they come, as parts of the cut. A block that an edge gets to sooner has gone by then, and one it is still crossing comes later. */
export interface Words {
  out: readonly [number, number];
  in: readonly [number, number];
  /** Everything in both posters, not only the words. */
  all?: boolean;
}
export const WORDS: Words = { out: [0, 0.22], in: [0.74, 0.95] };
export interface Cut {
  /** Which poster is on top and clipped. 'next' opens; 'this' closes over the next one. */
  top: 'next' | 'this';
  /** How long it takes, against the others: 1 is usual, and 1.15 is a long one. How many windows that is, is `length` of the Pace in ./tracks. */
  length?: number;
  /** Where it grows from when the poster has nothing marked, as parts of the view. Only for a poster that has no thing to mark: this does not follow the drawing. */
  at?: readonly [number, number];
  words?: Partial<Words>;
  /** 0 < p < 1. Close to 0 the poster being left must be whole, close to 1 the next one must be. */
  look: (p: number, s: Scene) => Look;
}

export const middle = (b: Box): { x: number; y: number } => ({ x: b.x + b.w / 2, y: b.y + b.h / 2 });
/** From a point to the furthest corner of the view: a circle this big covers it. */
export const reach = (x: number, y: number, view: { w: number; h: number }): number => Math.hypot(Math.max(x, view.w - x), Math.max(y, view.h - y));
/** Part of the way through another movement: 0 before `from`, 1 after `to`. */
export const span = (p: number, from: number, to: number): number => clamp((p - from) / (to - from));
/** Starts and stops gently. */
export const smooth = (t: number): number => {
  const u = clamp(t);
  return u * u * (3 - 2 * u);
};
/** From a to b by the same factor each step, for something small that travels. Both above nought. For what opens, use `swell`. */
export const zoom = (a: number, b: number, t: number): number => a * (b / a) ** t;
/** The size of something that fills the view as it grows. `zoom` waits and then lurches: what is seen is the area, so that is what has to grow evenly. */
export const swell = (a: number, b: number, t: number): number => lerp(a, b, clamp(t) ** 1.2);
/** How much is left of the words going, and there is of the words coming. */
export const wordsAt = (p: number, w: Partial<Words> = {}): { out: number; in: number } => ({ out: 1 - span(p, ...(w.out ?? WORDS.out)), in: span(p, ...(w.in ?? WORDS.in)) });

export const circle = (x: number, y: number, r: number): Shape => (r > 0 ? { x, y, r } : 'nothing');
/** One or more outlines. For a curve, give plenty of points. */
export const polys = (list: readonly (readonly Pt[])[], odd = false): Shape => (list.length ? { polys: list, odd } : 'nothing');
export const box = (left: number, top: number, right: number, bottom: number): Shape => polys([[[left, top], [right, top], [right, bottom], [left, bottom]]]);
/** Points along part of an ellipse, for the round parts of an outline. Angles in turns, 0 to the right, going round clockwise. */
export const curve = (x: number, y: number, rx: number, ry: number, from = 0, to = 1, n = 32): Pt[] =>
  Array.from({ length: n + 1 }, (_, i) => {
    const a = lerp(from, to, i / n) * Math.PI * 2;
    return [x + Math.cos(a) * rx, y + Math.sin(a) * ry] as const;
  });
/**
 * The same shape without what is far outside the view. Every pixel of a clip
 * is worked out, on the screen or not, so blades that reach twice as far cost
 * twice as much.
 */
export function cropped(s: Shape, view: { w: number; h: number }): Shape {
  if (typeof s === 'string' || !('polys' in s)) return s;
  const [low, right, foot] = [-CROP, view.w + CROP, view.h + CROP];
  const polys = s.polys.map((pts) => {
    if (pts.every(([x, y]) => x >= low && x <= right && y >= low && y <= foot)) return pts;
    return [[0, 1, low], [0, -1, -right], [1, 1, low], [1, -1, -foot]].reduce<readonly Pt[]>((l, [axis, way, at]) => cutAt(l, axis as 0 | 1, way, at), pts);
  });
  const left = polys.filter((l) => l.length > 2);
  return left.length ? { ...s, polys: left } : 'nothing';
}
const CROP = 8;
/** What there is of an outline on one side of an upright or a level line. */
function cutAt(pts: readonly Pt[], axis: 0 | 1, way: number, at: number): Pt[] {
  const out: Pt[] = [];
  pts.forEach((b, i) => {
    const a = pts[(i || pts.length) - 1];
    const [da, db] = [a[axis] * way - at, b[axis] * way - at];
    if (da >= 0 !== db >= 0) out.push([lerp(a[0], b[0], da / (da - db)), lerp(a[1], b[1], da / (da - db))]);
    if (db >= 0) out.push(b);
  });
  return out;
}
/** Whether it hides nothing of the view, and can be left off. One outline has to do it: where several meet there may be a seam. */
export function whole(s: Shape, view: { w: number; h: number }): boolean {
  if (typeof s === 'string') return s === 'all';
  if ('r' in s) return reach(s.x, s.y, view) <= s.r;
  return !s.odd && s.polys.some((pts) => !pts.some((a, i) => crosses(a, pts[(i + 1) % pts.length], view)) && holds(pts, view.w / 2, view.h / 2));
}
/** Whether any of a line between two points is in the view. */
function crosses(a: Pt, b: Pt, view: { w: number; h: number }): boolean {
  let [from, to] = [0, 1];
  for (const [k, far] of [[0, view.w], [1, view.h]] as const) {
    const go = b[k] - a[k];
    if (!go) {
      if (a[k] <= 0 || a[k] >= far) return false;
      continue;
    }
    const [p, q] = [-a[k] / go, (far - a[k]) / go];
    from = Math.max(from, Math.min(p, q));
    to = Math.min(to, Math.max(p, q));
  }
  return from < to;
}
function holds(pts: readonly Pt[], x: number, y: number): boolean {
  let is = false;
  pts.forEach(([ax, ay], i) => {
    const [bx, by] = pts[(i + 1) % pts.length];
    if (ay > y !== by > y && x < ((bx - ax) * (y - ay)) / (by - ay) + ax) is = !is;
  });
  return is;
}
const px = (v: number): string => `${Math.round(v * 10) / 10}px`;
/** Moves and sizes a part so that its middle, now at `home`, is at `x`, `y`. */
export const put = (x: number, y: number, home: { x: number; y: number }, k = 1): string => `translate(${px(x - home.x)}, ${px(y - home.y)}) scale(${Math.round(k * 1e4) / 1e4})`;

/** The shape as CSS, for a poster whose top is `up` pixels above the view's. */
export function clipPath(s: Shape, up = 0): string {
  if (s === 'all') return 'none';
  if (s === 'nothing') return 'inset(50%)';
  if ('r' in s) return `circle(${px(s.r)} at ${px(s.x)} ${px(s.y + up)})`;
  if (s.polys.length === 1) return `polygon(${s.polys[0].map(([x, y]) => `${px(x)} ${px(y + up)}`).join(', ')})`;
  const one = (pts: readonly Pt[]) => `M${pts.map(([x, y]) => `${Math.round(x * 10) / 10} ${Math.round((y + up) * 10) / 10}`).join('L')}Z`;
  return `path(${s.odd ? 'evenodd, ' : ''}"${s.polys.map(one).join('')}")`;
}
export { clamp, lerp };
