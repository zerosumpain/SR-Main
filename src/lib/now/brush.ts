/**
 * Small things several /now drawings need and the kit does not have: a colour
 * between two others, the site's own typefaces on a canvas, and a footprint of
 * a shape. No DOM beyond the canvas they are given, and none needed in a test.
 */
import type { Ctx } from './clock';
import type { Pt } from './cuts/cut';
import { clamp } from './maths';

const parts = (rgb: string): number[] | null => {
  const m = rgb.match(/^rgba?\(\s*([\d.]+)[,\s]+([\d.]+)[,\s]+([\d.]+)/);
  return m ? [Number(m[1]), Number(m[2]), Number(m[3])] : null;
};
const MIXED = new Map<string, string>();
/** `t` of the way from one colour to the other, to the nearest hundredth. A colour it can't read is left alone. */
export function mix(a: string, b: string, t: number): string {
  const k = Math.round(clamp(t) * 100);
  const key = `${a}|${b}|${k}`;
  let out = MIXED.get(key);
  if (out === undefined) {
    const [x, y] = [parts(a), parts(b)];
    out = x && y ? `rgb(${x.map((v, i) => Math.round(v + ((y[i] - v) * k) / 100)).join(', ')})` : a;
    // Drawings ask for the same few over and over; a change of theme leaves the old ones behind.
    if (MIXED.size > 600) MIXED.clear();
    MIXED.set(key, out);
  }
  return out;
}

let FACES = new WeakMap<object, { display: string; mono: string }>();
/** Read them again: the design studio has put others on the page. */
export const forgetFaces = (): void => void (FACES = new WeakMap());
/** The site's display and mono faces, for `ctx.font`. A canvas can't read a custom property by itself. */
export function faces(ctx: Ctx): { display: string; mono: string } {
  const el = ctx.canvas as HTMLCanvasElement | undefined;
  if (!el || typeof getComputedStyle === 'undefined') return { display: 'sans-serif', mono: 'monospace' };
  // By what it is in: a drawing has a second canvas for while a cut moves.
  const at = el.parentElement ?? el;
  let known = FACES.get(at);
  if (!known) {
    const css = getComputedStyle(el);
    known = { display: css.getPropertyValue('--font-display').trim() || 'sans-serif', mono: css.getPropertyValue('--font-mono').trim() || 'monospace' };
    FACES.set(at, known);
  }
  return known;
}

/** A closed shape from x, y, x, y... ready to fill. */
export function shape(x: Ctx, points: readonly number[]): void {
  x.beginPath();
  for (let i = 0; i + 1 < points.length; i += 2) {
    if (i) x.lineTo(points[i], points[i + 1]);
    else x.moveTo(points[i], points[i + 1]);
  }
  x.closePath();
  x.fill();
}

export function disc(x: Ctx, cx: number, cy: number, r: number): void {
  x.beginPath();
  x.arc(cx, cy, Math.max(0, r), 0, Math.PI * 2);
  x.fill();
}

/** A small label on a flat block, kept inside `width`. Returns its box. */
export function tag(x: Ctx, words: string, cx: number, top: number, width: number, paint: { block: string; words: string }, size = 14): { left: number; wide: number; tall: number } {
  x.font = `500 ${size}px ${faces(x).mono}`;
  const wide = (x.measureText(words)?.width ?? words.length * size * 0.6) + 16;
  const tall = size + 14;
  const left = clamp(cx - wide / 2, 0, Math.max(0, width - wide));
  x.fillStyle = paint.block;
  x.fillRect(left, top, wide, tall);
  x.fillStyle = paint.words;
  x.textAlign = 'left';
  x.textBaseline = 'middle';
  x.fillText(words, left + 8, top + tall / 2 + 1);
  return { left, wide, tall };
}

/**
 * Fills what is between two lines a piece at a time. A graphics card is quick with a plain four sided shape, and
 * has to be sent a picture of a long bent one. They overlap by a pixel, so that nothing shows where they meet.
 */
export function stripes(x: Ctx, a: readonly Pt[], b: readonly Pt[]): void {
  const past = ([p, q]: Pt, [X, Y]: Pt): Pt => {
    const long = Math.hypot(X - p, Y - q) || 1;
    return [X + ((X - p) / long) * 1.5, Y + ((Y - q) / long) * 1.5];
  };
  for (let i = 1; i < a.length; i++) {
    const [p, q] = [past(a[i - 1], a[i]), past(b[i - 1], b[i])];
    x.beginPath();
    x.moveTo(...a[i - 1]);
    x.lineTo(...p);
    x.lineTo(...q);
    x.lineTo(...b[i - 1]);
    x.fill();
  }
}
