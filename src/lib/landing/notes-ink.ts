// notes-ink.ts — the pen behind everything drawn by hand on the site's
// notebook paper (/projects as notes, the blog, /trips, Wildmind's pencilled
// map): lines, rings and tallies as plain SVG paths.
//
// The ink is cheap on purpose. Each stroke is drawn once, with a seeded
// wobble baked into its points, so it looks done by hand without a
// displacement filter or a redraw: the browser paints static paths.
//
// Pure and seeded: the same inputs give the same path on the server and in the
// browser, so hydration never redraws. A tally is one stroke per deploy
// (notes-ink.test.ts).

export type Pt = [number, number];

const r1 = (n: number) => Math.round(n * 10) / 10;

/** A small seeded generator (mulberry32), so a wobble is the same every time. */
export function rng(seed: number): () => number {
  let a = seed | 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** ± `amp`, from the pen's own generator. */
const jit = (r: () => number, amp: number) => (r() * 2 - 1) * amp;

/** Points joined by straight strokes. */
export const poly = (p: Pt[]) => 'M' + p.map(([x, y]) => `${r1(x)},${r1(y)}`).join(' L');

/** A smooth curve through the points (Catmull-Rom as cubic Béziers). */
export function smooth(p: Pt[]): string {
  if (p.length < 3) return poly(p);
  let d = `M${r1(p[0][0])},${r1(p[0][1])}`;
  for (let i = 0; i < p.length - 1; i++) {
    const a = p[i - 1] ?? p[i];
    const b = p[i];
    const c = p[i + 1];
    const e = p[i + 2] ?? c;
    d +=
      ` C${r1(b[0] + (c[0] - a[0]) / 6)},${r1(b[1] + (c[1] - a[1]) / 6)}` +
      ` ${r1(c[0] - (e[0] - b[0]) / 6)},${r1(c[1] - (e[1] - b[1]) / 6)} ${r1(c[0])},${r1(c[1])}`;
  }
  return d;
}

/** A straight stroke drawn by hand: both ends nudged, a slight bow in the middle. */
export function inkLine(r: () => number, x1: number, y1: number, x2: number, y2: number, amp = 0.6, bow = 0.015): string {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const len = Math.hypot(dx, dy) || 1;
  const b = jit(r, len * bow);
  return smooth([
    [x1 + jit(r, amp), y1 + jit(r, amp)],
    [x1 + dx / 2 - (dy / len) * b, y1 + dy / 2 + (dx / len) * b],
    [x2 + jit(r, amp), y2 + jit(r, amp)],
  ]);
}

/**
 * A loop drawn round something: a little more than one turn, so the pen
 * overshoots where it comes back, as a circled word is circled.
 */
export function inkRing(r: () => number, cx: number, cy: number, rx: number, ry: number, turns = 1.1, wob = 0.045): string {
  const a0 = -2.2 + jit(r, 0.35);
  const n = 16;
  const pts: Pt[] = [];
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    const a = a0 + t * Math.PI * 2 * turns;
    // The second pass drifts outwards a touch, as a hand does.
    const k = 1 + jit(r, wob) + (t > 0.9 ? 0.04 : 0);
    pts.push([cx + Math.cos(a) * rx * k, cy + Math.sin(a) * ry * k]);
  }
  return smooth(pts);
}

/* --------------------------------------------------------------- the tallies */

/** Room for one five-bar gate: four strokes 3px apart, the slash's overhang, a gap. */
export const GATE_PITCH = 15;

export interface Tally {
  d: string;
  /** Strokes left uncounted when the cell is too narrow for all the gates; shown as "+n". */
  more: number;
  /** Where the "+n" goes, in px. */
  moreX: number;
}

/**
 * One day's deploys as tally marks in a cell `w` wide and `h` tall: gates of
 * five (four uprights and a slash) from the left, then the odd strokes. Every
 * deploy is one stroke; when they do not all fit, the last gate's room says
 * "+n" instead of squeezing the strokes past counting.
 */
export function inkTally(count: number, w: number, h: number, seed: number): Tally {
  const r = rng(seed);
  const n = Math.max(0, Math.floor(count));
  const groups = Math.ceil(n / 5);
  const fit = Math.max(1, Math.floor((w + 4) / GATE_PITCH));
  const shown = groups <= fit ? n : (fit - 1) * 5;
  let d = '';
  const y0 = h - 1;
  const y1 = 1.5;
  for (let g = 0; g * 5 < shown; g++) {
    const gx = g * GATE_PITCH + 2;
    const k = Math.min(5, shown - g * 5);
    for (let s = 0; s < Math.min(4, k); s++) {
      const x = gx + s * 3;
      d += `M${r1(x + jit(r, 0.3))},${r1(y0 + jit(r, 0.4))} L${r1(x + jit(r, 0.5))},${r1(y1 + jit(r, 0.5))} `;
    }
    if (k === 5) d += `M${r1(gx - 1.5)},${r1(y0 - 2 + jit(r, 0.5))} L${r1(gx + 10.5)},${r1(y1 + 2 + jit(r, 0.5))} `;
  }
  return { d: d.trim(), more: n - shown, moreX: (fit - 1) * GATE_PITCH };
}
