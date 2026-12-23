/**
 * Keeps words and moving edges apart. A block of words that goes is gone before
 * the opening gets to it, and one that comes waits until the edge is past all
 * of it: words cut through by a shape look like a fault, and a reader may stop
 * there. A cut says when words go and come at the soonest and the latest
 * (`Words`); each block then keeps to its own place, so they come in after the
 * edge as it goes by. Sums only: ./running has the elements.
 */
import { clamp, type Box, type Cut, type Pt, type Scene, type Shape, type Words, WORDS } from './cut';

/** How finely a cut is looked at, in parts of it. */
const FINE = 1 / 64;
/** The least of a cut a block of words may take to go, and to come. */
const LEAST = { out: 0.04, in: 0.09 } as const;
/** However late the edge is, there has to be some of the cut left to come in by. */
const LAST = 0.96;

const inside = (pts: readonly Pt[], x: number, y: number): boolean => {
  let is = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const [[ax, ay], [bx, by]] = [pts[i], pts[j]];
    if (ay > y !== by > y && x < ((bx - ax) * (y - ay)) / (by - ay) + ax) is = !is;
  }
  return is;
};
/** Whether any of a line between two points is in the box. */
function crosses([ax, ay]: Pt, [bx, by]: Pt, b: Box): boolean {
  let [from, to] = [0, 1];
  for (const [at, go, low, high] of [[ax, bx - ax, b.x, b.x + b.w], [ay, by - ay, b.y, b.y + b.h]]) {
    if (!go) {
      if (at <= low || at >= high) return false;
      continue;
    }
    const [p, q] = [(low - at) / go, (high - at) / go];
    from = Math.max(from, Math.min(p, q));
    to = Math.min(to, Math.max(p, q));
  }
  return from < to;
}
/** How much of a box is inside a shape: none of it, all of it, or something between. */
export function shareOf(s: Shape, b: Box): 'none' | 'some' | 'all' {
  if (s === 'nothing') return 'none';
  if (s === 'all') return 'all';
  if ('r' in s) {
    const [left, right, up, down] = [s.x - b.x, b.x + b.w - s.x, s.y - b.y, b.y + b.h - s.y];
    if (Math.hypot(Math.max(left, right), Math.max(up, down)) <= s.r) return 'all';
    return Math.hypot(Math.max(0, -left, -right), Math.max(0, -up, -down)) >= s.r ? 'none' : 'some';
  }
  const at = (x: number, y: number): boolean => {
    const n = s.polys.reduce((k, p) => k + (inside(p, x, y) ? 1 : 0), 0);
    return s.odd ? n % 2 === 1 : n > 0;
  };
  const edged = s.polys.some((p) => p.some((a, i) => crosses(a, p[(i + 1) % p.length], b)));
  if (!edged) return at(b.x + b.w / 2, b.y + b.h / 2) ? 'all' : 'none';
  // The edge may only be where two pieces meet, with nothing to be seen of it.
  const [across, deep] = [Math.min(28, Math.ceil(b.w / 22)), Math.min(8, Math.ceil(b.h / 16))];
  for (let i = 0; i <= across; i++) for (let k = 0; k <= deep; k++) if (!at(b.x + (b.w * (0.01 + 0.98 * i)) / across, b.y + (b.h * (0.01 + 0.98 * k)) / deep)) return 'some';
  return 'all';
}

/** When each block of words goes, and comes, in one cut. */
export class Clearance {
  #cut: Cut;
  #scene: Scene;
  #seen = new Map<number, Shape>();

  constructor(cut: Cut, scene: Scene) {
    [this.#cut, this.#scene] = [cut, scene];
  }
  /** What the edge is, and which side of it the next poster is on. A cut only ever opens, so each is looked at once. */
  #open(k: number, b: Box): 'none' | 'some' | 'all' {
    let s = this.#seen.get(k);
    if (s === undefined) {
      const look = this.#cut.look(clamp(k * FINE, 0.001, 0.999), this.#scene);
      this.#seen.set(k, (s = look.clear ?? look.clip));
    }
    const share = shareOf(s, b);
    return this.#cut.top === 'next' || share === 'some' ? share : share === 'all' ? 'none' : 'all';
  }
  /** The first step for which it is so, from one to another. It stays so. */
  #first(from: number, to: number, so: (k: number) => boolean): number {
    let [lo, hi] = [from, to];
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (so(mid)) hi = mid;
      else lo = mid + 1;
    }
    return lo;
  }
  /** `b` in the view, or null for words that are out of it. */
  out(b: Box | null, words: Partial<Words> = {}): readonly [number, number] {
    const [from, to] = words.out ?? WORDS.out;
    const box = b && this.#seenPart(b);
    if (!box) return [from, to];
    const met = this.#first(0, Math.ceil(to / FINE) + 1, (k) => this.#open(k, box) !== 'none') - 1;
    const end = Math.min(to, Math.max(LEAST.out, met * FINE));
    return [Math.min(from, end - LEAST.out), end];
  }
  in(b: Box | null, words: Partial<Words> = {}): readonly [number, number] {
    const [from, to] = words.in ?? WORDS.in;
    const box = b && this.#seenPart(b);
    if (!box) return [from, to];
    const past = this.#first(Math.floor(from / FINE), Math.round(1 / FINE), (k) => this.#open(k, box) === 'all') * FINE;
    const start = clamp(past, from, Math.max(from, LAST));
    return [start, Math.min(1, Math.max(to, start + LEAST.in))];
  }
  #seenPart(b: Box): Box | null {
    const { w, h } = this.#scene.view;
    const [x, y] = [Math.max(0, b.x), Math.max(0, b.y)];
    const [r, d] = [Math.min(w, b.x + b.w), Math.min(h, b.y + b.h)];
    return r - x > 1 && d - y > 1 ? { x, y, w: r - x, h: d - y } : null;
  }
}
