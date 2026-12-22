/**
 * One orange disc turning into the four dials of the small print, and whatever
 * stood round it (footprints, or rays) into their ticks. Both ways into that
 * poster end like this: ./me-how starts from the heart, ./valley from the sun.
 */
import { mix } from '../brush';
import { DIALS, DIALS_DOWN, ticksOf } from '../dials';
import type { Palette } from '../palette';
import { lerp, middle, smooth, span, type Box, type Scene } from './cut';

/** A short straight line standing round a disc: which way from the middle and how far, how it leans (0 points outwards), how long and how thick. */
export interface Spoke {
  a: number;
  out: number;
  lean: number;
  long: number;
  wide: number;
}
export interface Whole {
  x: number;
  y: number;
  r: number;
  /** What stands round it, in order. */
  round: readonly Spoke[];
}

/** The dials that are on the page, with the disc each of them is. */
const dialsIn = (marks: Scene['marks']): { kind: (typeof DIALS)[number]; box: Box }[] => DIALS.flatMap((kind) => (marks[kind] ? [{ kind, box: marks[kind] }] : []));

/**
 * `t` is how far it has got, 0 to 1. Every dial takes a whole ring of what
 * stands round the disc with it. `colour` is what those are to begin with; a
 * tick is the ground showing through.
 */
export function split(x: CanvasRenderingContext2D, one: Whole, marks: Scene['marks'], t: number, c: Palette, colour: string): void {
  const dials = dialsIn(marks);
  const [left, right] = [Math.min(...dials.map((d) => d.box.x)), Math.max(...dials.map((d) => d.box.x))];
  const own = dials.map((d, k) => {
    // The outer ones let go first.
    const late = 0.12 * (1 - Math.abs(right > left ? ((d.box.x - left) / (right - left)) * 2 - 1 : 1 - k / 2));
    const go = smooth(span(t, late, 0.88 + late));
    const to = middle(d.box);
    return { ...d, go, x: lerp(one.x, to.x, go), y: lerp(one.y, to.y, go), r: lerp(one.r, d.box.w / 2, go) };
  });
  x.fillStyle = c.orange;
  // One on top of another, each with its own ring, so that where they are still one disc there is nothing on it.
  for (const d of own) {
    x.beginPath();
    x.arc(d.x, d.y, d.r, 0, 7);
    x.fill();
    const ticks = ticksOf(d.kind);
    x.strokeStyle = mix(colour, c.ground, span(d.go, 0.45, 0.8));
    const spokes = ticks.map((tick, i): Spoke => {
      const long = (d.box.w / 2) * tick.long;
      const to = { a: tick.a, out: d.box.w / 2 - long / 2, lean: 0, long, wide: 3 };
      // Nothing round it: each tick grows where it belongs.
      const was = one.round[Math.floor((i / ticks.length) * one.round.length)] ?? { ...to, out: one.r, long: 0 };
      return between(was, to, d.go);
    });
    stand(x, d, spokes);
  }
}
/** Part of the way from one to another, going round the disc and not across it. */
export const between = (a: Spoke, b: Spoke, t: number): Spoke => ({ a: lerp(a.a, b.a, t), out: lerp(a.out, b.out, t), lean: lerp(a.lean, b.lean, t), long: lerp(a.long, b.long, t), wide: lerp(a.wide, b.wide, t ** 0.4) });
/** Draws them round a point. All as thick as the first, so that it is a few lines and not hundreds; but not one, because a browser is slow to fill a line that crosses itself that often. */
export function stand(x: CanvasRenderingContext2D, at: { x: number; y: number }, spokes: readonly Spoke[]): void {
  if (!spokes.length) return;
  x.lineWidth = spokes[0].wide;
  x.beginPath();
  spokes.forEach(({ a, out, lean, long }, i) => {
    if (i && i % 24 === 0) {
      x.stroke();
      x.beginPath();
    }
    const [X, Y] = [at.x + Math.cos(a) * out, at.y + Math.sin(a) * out];
    const [u, v] = [(Math.cos(a + lean) * long) / 2, (Math.sin(a + lean) * long) / 2];
    x.moveTo(X - u, Y - v);
    x.lineTo(X + u, Y + v);
  });
  x.stroke();
}
/** Footprints, as short lines. They go round the heart, so they lie across the way out from it. They begin at the top, and that is where the angles begin. */
export const printsOf = (spots: readonly Box[] | undefined, heart: { x: number; y: number }): Spoke[] =>
  (spots ?? []).map((b) => {
    const { x, y } = middle(b);
    const a = Math.atan2(y - heart.y, x - heart.x);
    return { a: a < -Math.PI / 2 ? a + Math.PI * 2 : a, out: Math.hypot(x - heart.x, y - heart.y), lean: Math.PI / 2, long: b.w * 1.6, wide: b.w * 0.75 };
  });
/** The words of the small print, and its rules: they come in when the dials are down, or nearly. */
export const lateParts = (p: number, from = 0.78) => ({ late: { opacity: span(p, from, 0.97) } });
/** The dials draw themselves from here. */
export const DOWN = DIALS_DOWN;
