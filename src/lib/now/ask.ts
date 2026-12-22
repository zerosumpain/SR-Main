/**
 * A question mark made of the questions Daydream asked, and an exclamation
 * mark made of the times jkai used a tool, side by side and never quite at
 * rest. They take turns: a ripple runs down the question, its dot hops, and
 * the answer bursts out sideways in reply.
 */
import type { Again, Ctx, Moment, Painting, Size } from './clock';
import type { Mark } from './cuts/cut';
import { bump, clamp, easeOut, lerp, overshoot, spread, tally, whole } from './maths';

export interface MarkData {
  count: number;
  /** The part of the dot that is the other colour, 0..1; null when nobody has said. */
  share: number | null;
}
export const RIBS = 240;
export const BARS = 240;

/** The box both marks are drawn in. */
const BOX = { w: 420, h: 566, middle: 202 };
const RIB = 88;
const DOT = { y: 502, r: 50 };
/** Below this many the shape can't be read from its pieces, so its ghost is drawn behind them. */
const FEW = 40;
const TALK = 5;

interface Spot {
  x: number;
  y: number;
  /** The way the line is going there. */
  a: number;
}
/** The middle of the question mark's stroke: three quarters of a circle, then a curve down to the dot. */
function spine(): { spots: Spot[]; long: number } {
  const pts: [number, number][] = [];
  const end = Math.PI * 2 + Math.atan2(107, 90);
  for (let i = 0; i <= 90; i++) {
    const a = lerp(Math.PI, end, i / 90);
    pts.push([202 + Math.cos(a) * 140, 188 + Math.sin(a) * 140]);
  }
  const [p0, p1, p2, p3] = [[292, 295], [246, 334], [202, 356], [202, 414]];
  for (let i = 1; i <= 40; i++) {
    const t = i / 40;
    const u = 1 - t;
    pts.push([0, 1].map((k) => u ** 3 * p0[k] + 3 * u * u * t * p1[k] + 3 * u * t * t * p2[k] + t ** 3 * p3[k]) as [number, number]);
  }
  const spots: Spot[] = [];
  let long = 0;
  const at = pts.map((p, i) => (i ? (long += Math.hypot(p[0] - pts[i - 1][0], p[1] - pts[i - 1][1])) : 0));
  const STEP = 2;
  let k = 1;
  for (let i = 0; i <= Math.floor(long / STEP); i++) {
    const s = i * STEP;
    while (k < pts.length - 1 && at[k] < s) k++;
    const [a, b] = [pts[k - 1], pts[k]];
    const t = clamp((s - at[k - 1]) / (at[k] - at[k - 1]));
    spots.push({ x: lerp(a[0], b[0], t), y: lerp(a[1], b[1], t), a: Math.atan2(b[1] - a[1], b[0] - a[0]) });
  }
  return { spots, long };
}
const SPINE = spine();
const on = (s: number): Spot => SPINE.spots[clamp(Math.round(s / 2), 0, SPINE.spots.length - 1)];

/** Where the ripple is, 0 at the top and 1 at the dot. The question speaks first, then the answer. */
export function ripple(t: number, turn: Side): number {
  const at = (t % TALK) / TALK - (turn === 'ask' ? 0 : 0.42);
  return at / 0.36;
}

/** From this width of half the words stand beside the mark, so it moves over and fills the height. */
const BESIDE = 600;
export type Side = 'ask' | 'answer';
/**
 * Where a mark goes: its scale, and the left and top of its box. With room
 * for words beside them the two marks lean towards each other, one just left
 * of the seam and one just right of it; otherwise each has its half to itself.
 */
export function frameOf({ w, h }: Size, side: Side): { k: number; left: number; top: number } {
  if (w < BESIDE) {
    const k = Math.min(h / BOX.h, w / BOX.w);
    return { k, left: w / 2 - BOX.middle * k, top: (h - BOX.h * k) / 2 };
  }
  const k = Math.min((h * (side === 'ask' ? 0.94 : 0.91)) / BOX.h, w / 515);
  return { k, left: w * (side === 'ask' ? 0.6 : 0.31) - BOX.middle * k, top: h * 0.985 - BOX.h * k };
}
/** Its dot, for the cut that opens it. */
function dotOf(size: Size, side: Side): Mark {
  const { k, left, top } = frameOf(size, side);
  return { x: left + (BOX.middle - DOT.r) * k, y: top + (DOT.y - DOT.r) * k, w: DOT.r * 2 * k, h: DOT.r * 2 * k };
}
function begin(x: Ctx, size: Size, side: Side): number {
  const { k, left, top } = frameOf(size, side);
  x.save();
  x.translate(left, top);
  x.scale(k, k);
  return k;
}
/** The pointer, in the box's own units. */
function finger(m: Moment, size: Size, side: Side): { x: number; y: number } | null {
  const { k, left, top } = frameOf(size, side);
  return m.at && { x: (m.at.x - left) / k, y: (m.at.y - top) / k };
}

interface DotPaint {
  most: string;
  part: string;
  /** How far it is off the ground, 0..1. */
  hop: number;
  /** Nobody asked and nobody has said: an empty ring. */
  hollow: boolean;
}
function dot(x: Ctx, m: Moment, share: number | null, o: DotPaint): void {
  const pop = m.still ? 1 : overshoot((m.age - 0.9) / 0.7);
  // It stands still to be opened.
  const hop = m.still || m.age < 2 ? 0 : o.hop * (1 - clamp(m.out / 0.04));
  const r = DOT.r * pop;
  const y = DOT.y - hop * 26;
  if (o.hollow) {
    x.strokeStyle = o.most;
    x.lineWidth = 3;
    x.setLineDash([9, 9]);
    x.beginPath();
    x.arc(BOX.middle, y, Math.max(0, r - 2), 0, 7);
    x.stroke();
    x.setLineDash([]);
    return;
  }
  x.save();
  x.translate(BOX.middle, y);
  x.scale(1 - hop * 0.1, 1 + hop * 0.1);
  x.fillStyle = o.most;
  x.beginPath();
  x.arc(0, 0, r, 0, 7);
  x.fill();
  const part = clamp(share ?? 0);
  if (part > 0 && r > 0) {
    x.fillStyle = o.part;
    x.beginPath();
    x.moveTo(0, 0);
    x.arc(0, 0, r, -Math.PI / 2, -Math.PI / 2 + Math.min(part, 0.9999) * Math.PI * 2 * pop);
    x.fill();
  }
  x.restore();
}

export const question: Painting<MarkData, number> = {
  lay: (_size, d) => tally(d.count, RIBS).marks,
  among: 2,
  mark: (size) => dotOf(size, 'ask'),
  paint(x: Ctx, size: Size, n: number, m: Moment, d: MarkData): Again {
    const c = m.colours;
    begin(x, size, 'ask');
    const at = m.still ? -9 : ripple(m.t, 'ask');
    const near = finger(m, size, 'ask');
    if (n < FEW) {
      x.strokeStyle = c.line;
      x.lineWidth = RIB;
      x.beginPath();
      for (let s = 0; s <= SPINE.long; s += 12) x.lineTo(on(s).x, on(s).y);
      x.lineTo(on(SPINE.long).x, on(SPINE.long).y);
      x.stroke();
    }
    const gap = SPINE.long / Math.max(1, n);
    const thick = clamp(gap * 0.64, 0.9, 14);
    const quick = Math.min(0.012, 1.1 / Math.max(1, n));
    x.fillStyle = c.text;
    for (let i = 0; i < n; i++) {
      const s = (i + 0.5) * gap;
      const spot = on(s);
      const q = m.still ? 1 : overshoot((m.age - i * quick) / 0.7);
      if (q <= 0) continue;
      const lift = bump(s / SPINE.long - at, 0.055) + (near ? bump(Math.hypot(near.x - spot.x, near.y - spot.y), 70) : 0);
      // A small wave goes along it the whole time; the ripple rides on top of that.
      const idle = m.still ? 0 : Math.sin(s * 0.045 - m.t * 2.6) * 6 * q;
      const long = RIB * q + lift * 45 + idle;
      const [cos, sin] = [Math.cos(spot.a), Math.sin(spot.a)];
      x.save();
      x.translate(spot.x, spot.y);
      x.transform(cos, sin, -sin, cos, 0, 0);
      x.fillRect(-thick / 2, -long / 2 - lift * 9, thick, long);
      x.restore();
    }
    dot(x, m, d.share, { most: c.text, part: c.mark, hop: bump(at - 1.1, 0.09), hollow: d.share === null && !n });
    x.restore();
    return m.age < 2.5 || (at > -0.2 && at < 1.4) || near ? true : 'calm';
  },
};

interface AnswerLay {
  n: number;
  rows: number;
  /** The bars that stand for a tool that didn't work. */
  bad: Set<number>;
}
const TALL = 426;
/** Half its width at the top and at the foot. */
const WIDE = [135, 58] as const;

/** How many bars are pale: every failure while a bar is one tool, and never none when there were some. */
export function badBars(count: number, share: number | null, per: number): number {
  if (share === null) return 0;
  const bad = Math.round(whole(count) * (1 - clamp(share)));
  return bad ? Math.max(1, Math.round(bad / per)) : 0;
}

export const answer: Painting<MarkData, AnswerLay> = {
  lay(_size, d) {
    const { per, marks } = tally(d.count, BARS);
    return { n: marks, rows: Math.max(1, Math.ceil(marks / 3)), bad: new Set(spread(marks, badBars(d.count, d.share, per), 4)) };
  },
  among: 2,
  mark: (size) => dotOf(size, 'answer'),
  paint(x: Ctx, size: Size, lay: AnswerLay, m: Moment, d: MarkData): Again {
    const c = m.colours;
    const { n, rows } = lay;
    begin(x, size, 'answer');
    const at = m.still ? -9 : ripple(m.t, 'answer');
    const near = finger(m, size, 'answer');
    const half = (y: number) => lerp(WIDE[0], WIDE[1], clamp(y / TALL));
    if (n < FEW) {
      x.fillStyle = c.line;
      x.beginPath();
      x.moveTo(BOX.middle - half(0), 8);
      x.lineTo(BOX.middle + half(0), 8);
      x.lineTo(BOX.middle + half(TALL), 8 + TALL);
      x.lineTo(BOX.middle - half(TALL), 8 + TALL);
      x.fill();
    }
    const pitch = TALL / rows;
    const thick = clamp(pitch * 0.66, 1, 26);
    for (let i = 0; i < n; i++) {
      const row = Math.floor(i / 3);
      const y = (row + 0.5) * pitch;
      const q = m.still ? 1 : easeOut((m.age - row * Math.min(0.014, 1 / rows)) / 0.6);
      if (q <= 0) continue;
      const wide = half(y);
      const cell = (wide * 2) / 3;
      const inRow = row === rows - 1 ? n - row * 3 : 3;
      const place = (i % 3) + (3 - inRow) / 2 - 1;
      const push = bump(y / TALL - at, 0.09) * 34 + (near ? bump(Math.hypot(near.x - BOX.middle, near.y - y - 8), 80) * 26 : 0);
      const idle = m.still ? 0 : Math.sin(row * 0.32 - m.t * 2.2 + (i % 3) * 0.9) * 4;
      x.globalAlpha = q;
      x.fillStyle = lay.bad.has(i) ? c.mark : c.text;
      // Each side is thrown outwards, and the middle has to stretch.
      const grow = push * (place ? 0.12 : 0.3);
      x.fillRect(BOX.middle + (place - 0.5) * cell + 1.4 - grow + (1 - q) * (row % 2 ? 160 : -160) + place * push + idle, 8 + y - thick / 2, cell - 2.8 + grow * 2, thick);
    }
    x.globalAlpha = 1;
    dot(x, m, d.share === null ? null : 1 - clamp(d.share), { most: c.text, part: c.mark, hop: bump(at - 1.1, 0.09) * 0.7, hollow: d.share === null && !n });
    x.restore();
    return m.age < 2.5 || (at > -0.2 && at < 1.4) || near ? true : 'calm';
  },
};
