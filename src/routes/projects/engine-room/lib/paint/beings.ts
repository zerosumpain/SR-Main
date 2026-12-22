// beings.ts — the odd little figures that do the work in these drawings, as something that
// can walk, look, blink, squash when it lands and hold an idea up. Five shapes.
import type { Ctx } from '$lib/now/clock';
import { clamp } from '$lib/now/maths';
import { rod, slab, type Point } from './kit';

export interface Pose {
  tall: number;
  shape: number;
  fill: string;
  eye: string;
  /** The ground's colour: a line round it, so two that overlap are still two. */
  edge?: string;
  /** Where it is looking, -1..1 each way. */
  look?: Point;
  /** How open its eyes are. */
  open?: number;
  /** Below 1 it is squashed, above 1 it is stretched. */
  squash?: number;
  /** Radians it leans over by, about its feet. */
  lean?: number;
  /** Where it is in its walk, in radians. Null is standing. */
  walk?: number | null;
  /** 0 is by its side, 1 is right up. */
  arm?: number;
  /** What is in its hand. */
  holds?: 'idea' | null;
  hat?: boolean;
  paper?: string;
  ink?: string;
}

function body(c: Ctx, shape: number, h: number): void {
  c.beginPath();
  if (shape === 0) { c.moveTo(-38, -30); c.lineTo(-38, -h + 38); c.arc(0, -h + 38, 38, Math.PI, 0); c.lineTo(38, -30); }
  else if (shape === 1) { c.moveTo(-44, -30); c.quadraticCurveTo(-14, -h * 0.55, -5, -h + 4); c.arc(0, -h + 6, 6, Math.PI * 1.1, -Math.PI * 0.1); c.quadraticCurveTo(14, -h * 0.55, 44, -30); }
  else if (shape === 2) c.roundRect(-36, -h + 14, 72, h - 44, 7);
  else if (shape === 3) { c.moveTo(-28, -30); c.lineTo(-28, -h + 60); c.arc(0, -h + 38, 38, Math.PI * 0.78, Math.PI * 0.22); c.lineTo(28, -30); }
  else { c.moveTo(-40, -30); c.lineTo(-40, -h + 18); c.lineTo(-15, -h + 18); c.lineTo(-15, -h + 42); c.lineTo(15, -h + 42); c.lineTo(15, -h + 18); c.lineTo(40, -h + 18); c.lineTo(40, -30); }
  c.closePath();
}

/** Draws one with its feet at 0, 0. */
export function being(c: Ctx, p: Pose): void {
  const { tall: h, shape, fill, look = { x: 0.4, y: 0 }, open = 1, squash = 1, lean = 0, walk = null, arm = 0 } = p;
  const s = clamp(squash, 0.55, 1.35);
  c.save();
  c.rotate(lean);
  c.lineCap = 'butt';
  c.lineJoin = 'round';
  // Legs first: a stride each way, and the foot comes off the ground going forward.
  for (const side of [-1, 1] as const) {
    const a = walk === null ? 0 : walk + (side > 0 ? Math.PI : 0);
    const foot: [number, number] = [side * 15 + (walk === null ? 0 : Math.sin(a) * 15), walk === null ? 0 : -Math.max(0, Math.cos(a)) * 11];
    if (p.edge) rod(c, p.edge, 21, [side * 15, -38], [foot[0], foot[1]]);
    rod(c, fill, 13, [side * 15, -40], [foot[0], foot[1]]);
    slab(c, fill, foot[0] - 6.5, foot[1] - 7, 19, 7);
  }
  c.scale(1 / Math.sqrt(s), s);
  const shoulder: [number, number] = [30, -h * 0.46];
  if (arm > 0.02 || p.holds) {
    const up = clamp(arm, 0, 1.15);
    const angle = -0.5 + up * 1.75;
    const reach = 52;
    const hand: [number, number] = [shoulder[0] + Math.cos(-angle) * reach, shoulder[1] + Math.sin(-angle) * reach];
    if (p.edge) rod(c, p.edge, 22, shoulder, hand);
    c.lineCap = 'round';
    rod(c, fill, 13, shoulder, hand);
    c.lineCap = 'butt';
    if (p.holds === 'idea') {
      c.save();
      c.translate(hand[0] + 4, hand[1] - 16);
      c.rotate(0.12 + (1 - up) * 0.3);
      if (p.edge) slab(c, p.edge, -19, -25, 38, 48);
      slab(c, p.paper ?? fill, -16, -22, 32, 42);
      for (const [k, w] of [[0, 20], [1, 20], [2, 12]]) slab(c, p.ink ?? p.eye, -10, -13 + k * 10, w, 4);
      c.restore();
    }
  }
  body(c, shape, h);
  if (p.edge) { c.strokeStyle = p.edge; c.lineWidth = 8; c.stroke(); }
  c.fillStyle = fill;
  c.fill();
  if (p.hat) {
    if (p.edge) slab(c, p.edge, -30, -h - 38, 60, 42);
    slab(c, fill, -24, -h - 32, 48, 40);
    slab(c, fill, -42, -h + 1, 84, 11);
  }
  // The eyes slide over the face, and that is all it takes to look somewhere.
  const reach = shape === 1 ? 8 : shape === 3 ? 13 : 17;
  const [ex, ey] = [clamp(look.x, -1, 1) * reach, -h + (shape === 1 ? 88 : shape === 4 ? 62 : 50) + clamp(look.y, -1, 1) * 8];
  c.fillStyle = p.eye;
  for (const side of [-1, 1]) {
    c.beginPath();
    c.ellipse(ex + side * 9.5, ey, 7.2, Math.max(1.1, 7.2 * clamp(open, 0, 1.3)), 0, 0, Math.PI * 2);
    c.fill();
  }
  c.restore();
}

/** Which way to turn its eyes to look at `at` from where its face is. */
export const facing = (from: Point, at: Point, far = 150): Point => ({ x: clamp((at.x - from.x) / far, -1, 1), y: clamp((at.y - from.y) / far, -1, 1) });
/** The colour that shows on a coat. */
export const eyeOn = (fill: string): 'cream' | 'ink' => (['ink', 'deep', 'petrol', 'rust', 'olive'].includes(fill) ? 'cream' : 'ink');
