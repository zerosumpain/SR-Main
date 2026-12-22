// kit.ts — what the study's living drawings share. They are Paintings on the front page's
// clock ($lib/now/clock): plain functions of a size, some data and a moment. These add the
// three things that make a drawing seem to have weight and to notice the reader: springs,
// blinking, and speech.
import type { Ctx, Moment, Size } from '$lib/now/clock';
import { faces } from '$lib/now/brush';
import { clamp, noise } from '$lib/now/maths';

export interface Point { x: number; y: number }

/** A drawing made in its own units, and how it lies in the box it was given. */
export interface Frame { k: number; x: number; y: number }
export const fit = ({ w, h }: Size, W: number, H: number, ax = 0.5, ay = 0.5): Frame => {
  const k = Math.max(0.01, Math.min(w / W, h / H));
  return { k, x: (w - W * k) * ax, y: (h - H * k) * ay };
};
export const into = (f: Frame, at: Point | null): Point | null => at && { x: (at.x - f.x) / f.k, y: (at.y - f.y) / f.k };
export const outOf = (f: Frame, p: Point): Point => ({ x: f.x + p.x * f.k, y: f.y + p.y * f.k });

/** Seconds since this drawing was last painted, never a leap: a tab left for an hour carries on from where it was. */
export class Ticker {
  #last = -1;
  step(m: Pick<Moment, 't' | 'still'>): number {
    const dt = this.#last < 0 || m.still ? 0 : clamp(m.t - this.#last, 0, 0.05);
    this.#last = m.t;
    return dt;
  }
}

/** Something with weight on a spring. `k` is how stiff, `c` how soon it stops. */
export class Spring {
  v = 0;
  constructor(public x: number, readonly k = 120, readonly c = 14) {}
  to(target: number, dt: number): number {
    for (let left = dt; left > 0; left -= 0.008) {
      const s = Math.min(left, 0.008);
      this.v += (-(this.x - target) * this.k - this.v * this.c) * s;
      this.x += this.v * s;
    }
    return this.x;
  }
  set(x: number): void { this.x = x; this.v = 0; }
}
/** Closer to where it is going by the same share each moment, whatever the frame rate. */
export const ease = (from: number, to: number, rate: number, dt: number): number => to + (from - to) * Math.exp(-rate * dt);

/** How open an eye is at `t`, 0..1. No two with a different `seed` blink together, and now and then one blinks twice. */
export function blink(t: number, seed: number): number {
  const every = 3.4 + noise(seed, 31) * 2.4;
  const u = t / every + noise(seed, 32) * 9;
  const i = Math.floor(u);
  const s = (u - i - 0.1 - 0.6 * noise(i + seed * 17, 33)) * every;
  const shut = (at: number) => (at < 0 || at > 0.2 ? 1 : Math.abs(Math.cos((at / 0.2) * Math.PI)));
  return Math.min(shut(s), noise(i + seed * 17, 34) > 0.74 ? shut(s - 0.3) : 1);
}

/** Where a wandering eye is looking at `t`, -1..1 each way: still, then quickly somewhere else. */
export function wander(t: number, seed: number): Point {
  const u = t / 1.9 + noise(seed, 41) * 20;
  const i = Math.floor(u);
  const at = (n: number): Point => (noise(n + seed * 13, 42) < 0.3 ? { x: 0.35, y: 0 } : { x: noise(n + seed * 13, 43) * 2 - 1, y: noise(n + seed * 13, 44) * 1.2 - 0.6 });
  const q = clamp((u - i) / 0.09);
  const [a, b] = [at(i - 1), at(i)];
  return { x: a.x + (b.x - a.x) * q, y: a.y + (b.y - a.y) * q };
}

/** Lines of about `most` letters. */
export function wrap(words: string, most: number): string[] {
  const out: string[] = [''];
  for (const w of words.split(' ')) {
    const last = out[out.length - 1];
    if (last && last.length + w.length + 1 > most) out.push(w);
    else out[out.length - 1] = last ? `${last} ${w}` : w;
  }
  return out;
}

/** A speech bubble over `x`, `y` in the box's own pixels, kept inside it. */
export function say(c: Ctx, words: string, at: Point, size: Size, paint: { block: string; words: string }): void {
  const px = 14;
  const lines = wrap(words, Math.max(12, Math.min(34, Math.floor(size.w / 9.5))));
  c.font = `500 ${px}px ${faces(c).mono}`;
  const wide = Math.max(...lines.map((l) => c.measureText(l)?.width ?? l.length * px * 0.6)) + 22;
  const tall = lines.length * 19 + 15;
  const left = clamp(at.x - wide / 2, 6, Math.max(6, size.w - wide - 6));
  const top = Math.max(4, at.y - tall - 14);
  const tail = clamp(at.x, left + 16, left + wide - 16);
  c.fillStyle = paint.block;
  c.beginPath();
  c.rect(left, top, wide, tall);
  c.moveTo(tail - 9, top + tall - 1);
  c.lineTo(tail + 9, top + tall - 1);
  c.lineTo(tail, top + tall + 11);
  c.closePath();
  c.fill();
  c.fillStyle = paint.words;
  c.textAlign = 'left';
  c.textBaseline = 'middle';
  lines.forEach((l, i) => c.fillText(l, left + 11, top + 17 + i * 19));
}

/** A closed outline from pairs, filled. */
export function solid(c: Ctx, colour: string, ...points: readonly (readonly [number, number])[]): void {
  c.fillStyle = colour;
  c.beginPath();
  points.forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y)));
  c.closePath();
  c.fill();
}
export function slab(c: Ctx, colour: string, x: number, y: number, w: number, h: number, r = 0): void {
  c.fillStyle = colour;
  if (!r) return c.fillRect(x, y, w, h);
  c.beginPath();
  c.roundRect(x, y, w, h, r);
  c.fill();
}
export function dot(c: Ctx, colour: string, x: number, y: number, r: number): void {
  c.fillStyle = colour;
  c.beginPath();
  c.arc(x, y, Math.max(0, r), 0, Math.PI * 2);
  c.fill();
}
export function rod(c: Ctx, colour: string, width: number, ...points: readonly (readonly [number, number])[]): void {
  c.strokeStyle = colour;
  c.lineWidth = width;
  c.beginPath();
  points.forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y)));
  c.stroke();
}
