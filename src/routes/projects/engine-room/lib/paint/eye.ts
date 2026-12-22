// eye.ts — Daydream's own mark. Its iris is the day it thinks in: a wedge for every question
// there is time for, orange once the time for it has gone by. It looks at the reader's
// pointer, or about the room if there isn't one; its pupil opens when something comes close;
// and outside its hours it is asleep, though it will open a little if it is disturbed.
import type { Again, Ctx, Moment, Painting, Size } from '$lib/now/clock';
import type { Pt } from '$lib/now/cuts/cut';
import { bump, clamp, easeOut, lerp, noise } from '$lib/now/maths';
import { mix } from '$lib/now/brush';
import { blink, dot, ease, fit, into, outOf, say, Spring, Ticker, wander, type Frame, type Point } from './kit';

export interface EyeData {
  slots: number;
  /** How many of today's have gone by. */
  done: number;
  asleep: boolean;
  /** The time each question is due, to be told when it is pointed at. */
  times: string[];
  /** It is the size of a stamp: no lashes, no talking. */
  tiny?: boolean;
  /** The next poster comes out of it, so it holds its gaze while it is left. */
  cuts?: boolean;
}
interface EyeLay {
  f: Frame;
  tick: Ticker;
  gx: Spring;
  gy: Spring;
  pupil: Spring;
  lid: number;
  up: number[];
}
const [W, H, HALF] = [1170, 880, 560];
const [IN, OUT] = [100, 262];
const GLINT = { x: 36, y: -38, r: 27 };
const TAU = Math.PI * 2;

/** The edge of a lid: `lift` is how far its middle is from the corners, and it is fullest a little inwards. */
export function lid(lift: number, n = 40): Pt[] {
  return Array.from({ length: n + 1 }, (_, i) => {
    const u = (i / n) * 2 - 1;
    return [u * HALF, -lift * (1 - Math.abs(u) ** 2.15) ** 0.92 * (1 - u * 0.05)] as const;
  });
}
/** How far the iris moves when it looks right over there. */
const FAR = { x: 188, y: 74 };

export const eye: Painting<EyeData, EyeLay> = {
  cuts: true,
  lay: (size, d, was) => ({
    f: fit(size, W, H),
    tick: was?.tick ?? new Ticker(),
    gx: was?.gx ?? new Spring(0, 210, 24),
    gy: was?.gy ?? new Spring(0, 210, 24),
    pupil: was?.pupil ?? new Spring(1, 60, 11),
    lid: was?.lid ?? (d.asleep ? 0 : 1),
    up: Array.from({ length: d.slots }, (_, i) => was?.up[i] ?? 0),
  }),
  /** The one that is the colour of the next ground: the glint at night, and the pupil by day. */
  mark(_size, { f }, _d, { dark }) {
    const c = outOf(f, { x: W / 2 + (dark ? GLINT.x : 0), y: H / 2 + 20 + (dark ? GLINT.y : 0) });
    const r = (dark ? GLINT.r : IN - 8) * f.k;
    return { x: c.x - r, y: c.y - r, w: r * 2, h: r * 2 };
  },
  paint(c: Ctx, size: Size, l: EyeLay, m: Moment, d: EyeData): Again {
    const p = m.colours;
    const dt = l.tick.step(m);
    const at = m.still ? null : into(l.f, m.at);
    const here: Point | null = at && { x: at.x - W / 2, y: at.y - H / 2 - 20 };
    // Being left: it looks straight ahead and keeps still, because the next poster is coming out of it.
    const leaving = d.cuts ? clamp(m.out / 0.03) : 0;
    const idle = m.still ? { x: 0, y: 0 } : wander(m.t, 1);
    const want = here ? { x: clamp(here.x / 620, -1, 1), y: clamp(here.y / 380, -1, 1) } : idle;
    const near = here ? bump(Math.hypot(here.x, here.y), 420) : 0;
    const gx = lerp(l.gx.to(want.x * FAR.x, dt), 0, leaving);
    const gy = lerp(l.gy.to(want.y * FAR.y, dt), 0, leaving);
    const wide = lerp(l.pupil.to(0.84 + near * 0.3 + (m.still ? 0.08 : Math.sin(m.t * 0.7) * 0.05), dt), 0.92, leaving);

    // Lids. Asleep it is shut, but for a crack if the pointer comes near.
    const rest = d.asleep ? near * 0.42 : 1;
    l.lid = m.still || (leaving && !d.asleep) ? rest : ease(l.lid, rest, 7, dt);
    const arrive = m.still ? 1 : easeOut((m.age - 0.15) / 0.7);
    const wink = m.still || leaving ? 1 : blink(m.t, 3);
    const open = clamp(l.lid * arrive * wink);
    // The upper lid follows the gaze down, as a real one does.
    const top = lid(lerp(-128, 318 - gy * 0.42, open));
    const low = lid(lerp(-150, -292 - gy * 0.18, open));

    c.save();
    c.translate(l.f.x, l.f.y);
    c.scale(l.f.k, l.f.k);
    c.translate(W / 2, H / 2 + 20);
    c.lineJoin = 'round';
    c.lineCap = 'round';

    // The socket: the lid itself, a flat shape behind everything, that shows as it comes down.
    const brow = lid(372);
    trace(c, [...brow, ...[...lid(-150)].reverse()]);
    c.fillStyle = p.deep;
    c.fill();

    const seen = [...top, ...[...low].reverse()];
    c.save();
    trace(c, seen);
    c.fillStyle = p.cream;
    c.fill();
    c.clip();
    iris(c, l, d, m, { gx, gy, wide, here, dt });
    // The lid throws a flat shadow on the eye under it.
    trace(c, [...top, ...[...top].reverse().map(([x, y]): Pt => [x, y + 26 * open])]);
    c.fillStyle = p.deep;
    c.globalAlpha = 0.3;
    c.fill();
    c.globalAlpha = 1;
    c.restore();

    if (!d.tiny) lashes(c, p.ink, top, open, m);
    // The lash line, thick in the middle and gone at the corners.
    trace(c, [...top, ...[...top].reverse().map(([x, y]): Pt => [x, y - 10 - 27 * (1 - (x / HALF) ** 2)])]);
    c.fillStyle = p.ink;
    c.fill();
    c.strokeStyle = p.ink;
    c.lineWidth = 10;
    c.stroke();
    // A crease in the lid above it.
    c.strokeStyle = mix(p.deep, p.ink, 0.55);
    c.lineWidth = 9;
    line(c, lid(lerp(150, 352, open)).slice(5, -5));
    if (d.asleep && !d.tiny && !m.still) snore(c, p.cream, m.t, 1 - near);
    c.restore();

    if (here && !d.tiny && !leaving && open > 0.5) {
      const i = pointed(here, gx, gy, d.slots);
      if (i !== null && d.times[i]) {
        const a = ((i + 0.5) / d.slots) * TAU - Math.PI / 2;
        say(c, `${d.times[i]}, question ${i + 1}${i < d.done ? ', gone by' : ''}`, outOf(l.f, { x: W / 2 + gx + Math.cos(a) * OUT * 0.8, y: H / 2 + 20 + gy + Math.sin(a) * OUT * 0.8 - 26 }), size, { block: p.paper, words: p.ink });
      }
    }
    return m.out > 0 && m.out < 1 ? 'calm' : true;
  },
};

/** Which wedge is under the pointer. */
function pointed(here: Point, gx: number, gy: number, slots: number): number | null {
  const [x, y] = [here.x - gx, here.y - gy];
  const far = Math.hypot(x, y);
  if (far < IN * 0.7 || far > OUT * 1.1 || !slots) return null;
  return Math.floor((((Math.atan2(y, x) + Math.PI / 2) / TAU + 1) % 1) * slots);
}

function iris(c: Ctx, l: EyeLay, d: EyeData, m: Moment, g: { gx: number; gy: number; wide: number; here: Point | null; dt: number }): void {
  const p = m.colours;
  c.save();
  c.translate(g.gx, g.gy);
  // Seen from the side a round thing is narrower.
  const turn = Math.hypot(g.gx / FAR.x, (g.gy / FAR.y) * 0.5);
  c.rotate(Math.atan2(g.gy, g.gx || 0.001));
  c.scale(1 - 0.09 * clamp(turn), 1);
  c.rotate(-Math.atan2(g.gy, g.gx || 0.001));
  dot(c, p.ink, 0, 0, OUT + 15);
  const on = g.here && pointed(g.here, g.gx, g.gy, d.slots);
  const hole = IN * g.wide;
  c.lineCap = 'butt';
  for (let i = 0; i < d.slots; i++) {
    l.up[i] = m.still ? 0 : ease(l.up[i] ?? 0, i === on ? 1 : 0, 14, g.dt);
    const born = m.still ? 1 : easeOut((m.age - 0.35 - i * 0.035) / 0.5);
    if (born <= 0) continue;
    const [a, b] = [i / d.slots, (i + 1) / d.slots].map((v) => v * TAU - Math.PI / 2);
    const past = i < d.done;
    const face = past ? p.orange : p.petrol;
    const out = lerp(hole, OUT + l.up[i] * 11, born);
    const gap = 2.6;
    c.beginPath();
    c.arc(0, 0, out, a + gap / out, b - gap / out);
    c.arc(0, 0, hole, b - gap / hole, a + gap / hole, true);
    c.closePath();
    c.fillStyle = face;
    c.fill();
    // Fibres: what makes it an iris and not a pie.
    const n = Math.max(3, Math.round(76 / d.slots));
    c.strokeStyle = past ? p.burnt : p.deep;
    c.lineWidth = 3.4;
    c.beginPath();
    for (let k = 0; k < n; k++) {
      const t = lerp(a, b, (k + 0.5 + (noise(i * 9 + k, 2) - 0.5) * 0.5) / n);
      const from = hole + 6 + noise(i * 9 + k, 3) * 26;
      const to = Math.min(out - 10, from + 44 + noise(i * 9 + k, 4) * 82);
      if (to <= from) continue;
      c.moveTo(Math.cos(t) * from, Math.sin(t) * from);
      c.lineTo(Math.cos(t) * to, Math.sin(t) * to);
    }
    c.stroke();
  }
  dot(c, p.ink, 0, 0, hole);
  // The light is in the room and not in the eye, so it moves less than the eye does.
  c.translate(-g.gx * 0.16, -g.gy * 0.16);
  dot(c, d.cuts ? p.cream : p.paper, GLINT.x, GLINT.y, GLINT.r);
  dot(c, p.cream, -34, 34, 9);
  c.restore();
}

function lashes(c: Ctx, colour: string, top: readonly Pt[], open: number, m: Moment): void {
  c.fillStyle = colour;
  const N = 11;
  for (let k = 0; k < N; k++) {
    const u = 0.09 + (k / (N - 1)) * 0.82;
    const [x, y] = top[Math.round(u * (top.length - 1))];
    const way = u < 0.5 ? -1 : 1;
    const flick = m.still ? 0 : Math.sin(m.t * 1.3 + k * 0.7) * 0.025;
    // Up and outwards when it is open, down on the cheek when it is shut.
    const a = lerp(Math.PI / 2 - (u - 0.5) * 0.9, -Math.PI / 2 + (u - 0.5) * 1.75, clamp(open * 1.25)) + flick;
    const long = 78 + 44 * Math.sin(u * Math.PI);
    const curl = way * (0.34 + Math.abs(u - 0.5) * 0.5) * (open > 0.4 ? 1 : -0.4);
    const base = y - 12 * clamp(open);
    const at = (r: number, t: number, off: number): [number, number] => [x + Math.cos(t) * r - Math.sin(t) * off, base + Math.sin(t) * r + Math.cos(t) * off];
    const [l0, r0] = [at(0, a, 15), at(0, a, -15)];
    const tip = at(long, a + curl, 0);
    c.beginPath();
    c.moveTo(...l0);
    c.quadraticCurveTo(...at(long * 0.62, a + curl * 0.18, 9), ...tip);
    c.quadraticCurveTo(...at(long * 0.55, a + curl * 0.18, -9), ...r0);
    c.closePath();
    c.fill();
  }
}

function snore(c: Ctx, colour: string, t: number, how: number): void {
  c.fillStyle = colour;
  for (let k = 0; k < 3; k++) {
    const q = (t / 4 + k / 3) % 1;
    const s = 26 + q * 44;
    c.save();
    c.globalAlpha = Math.sin(q * Math.PI) * how;
    c.translate(330 + q * 130 + Math.sin(q * 7) * 14, -210 - q * 200);
    c.rotate(-0.16);
    c.beginPath();
    for (const [i, [x, y]] of [[0, 0], [1, 0], [1, 0.22], [0.42, 0.78], [1, 0.78], [1, 1], [0, 1], [0, 0.78], [0.58, 0.22], [0, 0.22]].entries()) (i ? c.lineTo(x * s, y * s) : c.moveTo(x * s, y * s));
    c.closePath();
    c.fill();
    c.restore();
  }
  c.globalAlpha = 1;
}

function trace(c: Ctx, pts: readonly Pt[]): void {
  c.beginPath();
  pts.forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y)));
  c.closePath();
}
function line(c: Ctx, pts: readonly Pt[]): void {
  c.beginPath();
  pts.forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y)));
  c.stroke();
}
