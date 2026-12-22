/**
 * The O of NOW: a ring that fills up to the next real check of the figures,
 * with one dot inside for each person here. The hollow one is the reader.
 */
import type { Again, Ctx, Moment, Painting, Size } from './clock';
import { clamp, easeOut, lerp, overshoot, tally, whole } from './maths';

export interface RingData {
  /** People here, the reader included; null while the counter isn't answering. */
  here: number | null;
  /** The wait in hand (NowLive.next); null while asking, or before the page has woken up. */
  next: { from: number; ms: number } | null;
}
interface RingLay {
  dots: number;
  /** How many there were before this change. */
  had: number;
  /** Bumped by every new wait, to run the old ring out before the new one fills. */
  from: number | null;
}

/** Most dots inside the ring before one stands for several people. */
export const RING_CAP = 90;
/** Drawn on a 400 by 400 square, as the letters beside it are. */
const R = 160;
const THICK = 80;
const HOLE_R = R - THICK / 2;
/** The hole, as a part of the ring's outside. */
export const HOLE = (R - THICK / 2) / (R + THICK / 2);
/** How much of the hole the next poster fills while the O opens. The people go round in what is left. */
export const RIM = 0.85;
/** How much of the cut it takes to shove them there. The disc fills the hole in about as long. */
const SHOVED = 0.1;
/** Going out, the ring gets thinner from the outside, so the hole is what grows. */
const thickAt = (out: number): number => THICK * (1 - 0.45 * out);
/** How far out the ring reaches by then, as a part of where it began. */
export const outerAt = (out: number): number => (HOLE_R + thickAt(out)) / (HOLE_R + THICK);

/** How full the ring is, 0..1. Full while a check is being made. */
export const filled = (next: RingData['next'], now: number): number => (next ? clamp((now - next.from) / Math.max(1, next.ms)) : 1);

/** Where dot `i` of `n` sits, from the middle, in the 400 square. The first is the reader. */
export function dotAt(i: number, n: number, turn: number): { x: number; y: number; r: number } {
  if (n <= 1) return { x: 0, y: 0, r: 34 };
  if (n <= 7) {
    const a = (i / n) * Math.PI * 2 - 1.2 + turn;
    return { x: Math.cos(a) * 62, y: Math.sin(a) * 62, r: n <= 3 ? 30 : 23 };
  }
  const a = i * 2.39996 + turn;
  const d = 98 * Math.sqrt((i + 0.4) / n);
  return { x: Math.cos(a) * d, y: Math.sin(a) * d, r: Math.min(20, (98 * 0.72) / Math.sqrt(n)) };
}

function arc(x: Ctx, R: number, from: number, to: number, colour: string): void {
  if (to - from < 0.0005) return;
  const start = -Math.PI / 2;
  x.strokeStyle = colour;
  x.beginPath();
  x.arc(0, 0, R, start + from * Math.PI * 2, start + to * Math.PI * 2);
  x.stroke();
}

/** The same dot once it has been pushed out to the rim, sharing it evenly. */
export function rimAt(i: number, n: number, turn: number): { x: number; y: number; r: number } {
  const d = (HOLE_R * (1 + RIM)) / 2;
  const a = (i / Math.max(1, n)) * Math.PI * 2 - 1.2 + turn;
  return { x: Math.cos(a) * d, y: Math.sin(a) * d, r: Math.min(HOLE_R * (1 - RIM) * 0.4, (Math.PI * d) / Math.max(1, n) * 0.8) };
}

export const ring: Painting<RingData, RingLay> = {
  cuts: true,
  lay: (_size, d, was) => {
    const dots = tally(d.here, RING_CAP).marks;
    return { dots, had: was?.dots ?? dots, from: d.next?.from ?? null };
  },
  paint(x: Ctx, size: Size, lay: RingLay, m: Moment, d: RingData): Again {
    const c = m.colours;
    const thick = thickAt(m.out);
    const R = HOLE_R + thick / 2;
    x.save();
    x.translate(size.w / 2, size.h / 2);
    const k = Math.min(size.w, size.h) / 400;
    x.scale(k, k);
    x.lineWidth = thick;
    if (m.still || !d.next) arc(x, R, 0, 1, c.orange);
    else {
      const f = filled(d.next, m.now);
      // The last ring runs out of the way in the first second of the new one.
      const gone = easeOut((m.now - d.next.from) / 1100);
      arc(x, R, 0, 1, c.burnt);
      arc(x, R, gone, 1, c.orange);
      arc(x, R, 0, f, c.orange);
      if (gone >= 1) {
        const a = f * Math.PI * 2 - Math.PI / 2;
        x.fillStyle = c.text;
        x.beginPath();
        x.arc(Math.cos(a) * R, Math.sin(a) * R, 9 + Math.sin(m.t * 3) * 1.5, 0, 7);
        x.fill();
      }
    }
    const n = lay.dots;
    const turn = m.still ? 0 : m.t * 0.16;
    const pushed = easeOut(m.out / SHOVED);
    for (let i = 0; i < n; i++) {
      const [at, rim] = [dotAt(i, n, turn), rimAt(i, n, turn)];
      const p = { x: lerp(at.x, rim.x, pushed), y: lerp(at.y, rim.y, pushed), r: lerp(at.r, rim.r, pushed) };
      const born = m.still ? 1 : i >= lay.had ? overshoot((m.changed - (i - lay.had) * 0.05) / 0.9) : overshoot((m.age - 0.25 - i * 0.04) / 0.8);
      const r = p.r * born * (i === 0 && !m.still ? 1 + Math.sin(m.t * 2.2) * 0.05 : 1);
      if (r <= 0) continue;
      x.beginPath();
      if (i === 0) {
        x.lineWidth = Math.max(m.out ? 1 : 3, p.r * 0.34);
        x.strokeStyle = c.text;
        x.arc(p.x, p.y, Math.max(0.5, r - x.lineWidth / 2), 0, 7);
        x.stroke();
      } else {
        x.fillStyle = c.text;
        x.arc(p.x, p.y, r, 0, 7);
        x.fill();
      }
    }
    x.restore();
    return whole(d.here) || d.next ? (m.age < 2 || m.changed < 2 ? true : 'calm') : false;
  },
};
