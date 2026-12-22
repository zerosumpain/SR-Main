// piles.ts — every note of the last few weeks as a sheet of paper on one of three piles, and
// my stamp. It comes down on the useful pile now and then, or at once if the reader points at
// it; the sheets jump, and each blow leaves its mark on the top one. The piles fan open under
// a pointer, as the front page's do.
import type { Again, Ctx, Moment, Painting, Size } from '$lib/now/clock';
import { mix } from '$lib/now/brush';
import { bump, clamp, easeOut, lerp, noise } from '$lib/now/maths';
import type { Palette } from '$lib/now/palette';
import { fade } from '$lib/now/palette';
import { falling } from './cuts';
import { ease, into, outOf, Spring, Ticker, type Frame } from './kit';

/** The tallest a pile is drawn. */
export const MOST = 70;
export interface PilesData { /** Waiting, useful, not useful: how many sheets of each. */ sheets: readonly [number, number, number] }
interface PilesLay { f: Frame; W: number; x: number[]; dx: number; dy: number; step: number[]; base: number; tick: Ticker; fan: number[]; jump: Spring[]; lift: Spring; at: number; hit: number; down: number; marks: number; ready: number }

const H = 760;
/** How long the stamp takes to come down and be lifted off again, and how long it waits. */
const BLOW = { wind: 0.34, fall: 0.11, rest: 0.42, every: 5.2 } as const;
const HOVER = 118;

function diamond(c: Ctx, x: number, y: number, dx: number, dy: number, turn = 0): void {
  c.beginPath();
  c.moveTo(x - dx, y + turn * dy);
  c.lineTo(x + turn * dx, y - dy);
  c.lineTo(x + dx, y - turn * dy);
  c.lineTo(x - turn * dx, y + dy);
  c.closePath();
}

/** How high the stamp is above the pile at `s` seconds into a blow: up first, then all at once. */
export function height(s: number): number {
  if (s < 0) return 1;
  if (s < BLOW.wind) return 1 + 0.42 * easeOut(s / BLOW.wind);
  if (s < BLOW.wind + BLOW.fall) return 1.42 * (1 - ((s - BLOW.wind) / BLOW.fall) ** 2);
  const after = s - BLOW.wind - BLOW.fall;
  return after < BLOW.rest ? 0 : easeOut((after - BLOW.rest) / 0.7);
}

export const piles: Painting<PilesData, PilesLay> = {
  cuts: true,
  lay(size, d, was, { small }) {
    const k = size.h / H;
    const W = size.w / k;
    const room = W / 3;
    const dx = Math.min(room * 0.43, 158);
    const dy = dx * 0.36;
    const base = H - dy - 10;
    const tall = base - (small ? 60 : 40) - dy;
    return {
      f: { k, x: 0, y: 0 }, W, x: [0, 1, 2].map((i) => room * (i + 0.5)), dx, dy, base,
      step: d.sheets.map((n) => clamp((tall - 40) / Math.max(1, n), 1.2, 7)),
      tick: was?.tick ?? new Ticker(), fan: was?.fan ?? [0, 0, 0], jump: was?.jump ?? [0, 0, 0].map(() => new Spring(0, 340, 13)), lift: was?.lift ?? new Spring(1, 90, 14),
      at: was?.at ?? -1, hit: was?.hit ?? -99, down: was?.down ?? 1.8, marks: was?.marks ?? 0, ready: was?.ready ?? 0,
    };
  },
  /** The knob of the stamp, where it waits. Its spots are the paper it will land on, and the knob when it has. */
  mark(_s, l, d) {
    const top = l.base - Math.max(0, Math.min(MOST * 2, d.sheets[1]) - 1) * l.step[1];
    const round = (y: number, rx: number, ry: number) => {
      const a = outOf(l.f, { x: l.x[1], y });
      return { x: a.x - rx * l.f.k, y: a.y - ry * l.f.k, w: rx * 2 * l.f.k, h: ry * 2 * l.f.k };
    };
    const r = l.dx * 0.36;
    return { ...round(top - HOVER - l.dx * 1.32, r, r), spots: [round(top, l.dx * 0.74, l.dy * 0.74), round(top - l.dx * 1.32, r, r)] };
  },
  paint(c: Ctx, _size: Size, l: PilesLay, m: Moment, d: PilesData): Again {
    const p = m.colours;
    const dt = l.tick.step(m);
    const calm = clamp(m.out / 0.025);
    const at = m.still || calm === 1 ? null : into(l.f, m.at);
    const over = at ? l.x.findIndex((x) => Math.abs(at.x - x) < l.dx * 1.1) : -1;

    // When the next blow is: on its own time, or as the pointer comes to the useful pile.
    if (!m.still) {
      if (over === 1 && l.at !== 1 && m.t > l.hit + 1.3) l.down = m.t;
      l.at = over;
      if (m.t > l.down + BLOW.every) l.down = m.t;
    }
    const s = m.still || m.age < 1.6 ? -1 : m.t - l.down;
    const landed = l.down + BLOW.wind + BLOW.fall;
    if (!m.still && s >= BLOW.wind + BLOW.fall && l.hit < landed) {
      l.hit = landed;
      l.marks++;
      l.jump[1].v += 300;
      l.jump[0].v += 120;
      l.jump[2].v += 120;
    }

    c.save();
    c.scale(l.f.k, l.f.k);
    c.lineJoin = 'round';
    const covers = [p.soft, p.mark, p.mark2];
    for (let i = 0; i < 3; i++) {
      const n = Math.min(MOST * 2, d.sheets[i]);
      l.fan[i] = m.still ? 0 : ease(l.fan[i], over === i ? 1 : 0, 9, dt);
      const jump = m.still ? 0 : l.jump[i].to(0, dt);
      empty(c, p, l.x[i], l.base, l.dx, l.dy);
      const breath = m.still ? -99 : (((m.t + i * 1.7) % 6.5) / 1.5) * n * 1.3 - 6;
      const point = at ? clamp((l.base - at.y) / l.step[i], 0, n) : n / 2;
      for (let j = 0; j < n; j++) {
        const q = m.still ? 1 : easeOut((m.age - j * 0.012 - i * 0.14) / 0.65);
        if (q <= 0) break;
        const lift = bump(j - breath, 5) * 3 + l.fan[i] * (clamp((j - point) / 6 + 0.5)) * 20 + Math.max(-l.step[i] * j * 0.24, jump * (j + 1) * (n < 4 ? 0.9 : 1.6 / n) * 2.4);
        const turn = (noise(j + i * 99) - 0.5) * 0.1 + l.fan[i] * bump(j - point, 5) * 0.05 * (j % 2 ? 1 : -1);
        const x = l.x[i] + (noise(j + i * 99, 2) - 0.5) * l.dx * 0.07 + bump(j - breath, 7) * (j % 2 ? 2 : -2);
        const y = l.base - j * l.step[i] - Math.max(0, lift) - (1 - q) * 220;
        const last = j === n - 1;
        c.globalAlpha = Math.min(1, q * 1.7);
        c.fillStyle = last ? covers[i] : p.paper;
        c.strokeStyle = fade(p.ink, 0.72);
        c.lineWidth = 1.5;
        diamond(c, x, y, l.dx, l.dy, turn);
        c.fill();
        c.stroke();
        if (last) face(c, p, l, i, x, y);
      }
      c.globalAlpha = 1;
    }

    // The stamp.
    const top = l.base - Math.max(0, Math.min(MOST * 2, d.sheets[1]) - 1) * l.step[1];
    const bob = m.still ? 0 : Math.sin(m.t * 1.6) * 5;
    const high = lerp(height(s) * HOVER + (s < 0 || s > 1.6 ? bob : 0), HOVER * (1 - falling(m.out)), calm);
    const since = m.still ? 99 : m.t - l.hit;
    if (since < 0.5) dust(c, p, l, l.x[1], top, since);
    const squash = since >= 0 && since < 0.24 ? 1 - 0.13 * Math.sin((since / 0.24) * Math.PI) : 1;
    stamp(c, p, l.x[1], top - high, l.dx, squash, high);
    c.restore();
    return m.age < 2.4 || at || since < 1.4 || (s >= 0 && s < 2) ? true : 'calm';
  },
};

/** Where a pile would be: the desk isn't bare for no reason. */
function empty(c: Ctx, p: Palette, x: number, y: number, dx: number, dy: number): void {
  c.strokeStyle = p.line;
  c.lineWidth = 4;
  c.setLineDash([12, 10]);
  diamond(c, x, y, dx, dy);
  c.stroke();
  c.setLineDash([]);
}

function face(c: Ctx, p: Palette, l: PilesLay, i: number, x: number, y: number): void {
  const on = (u: number, v: number): [number, number] => [x + (u - v) * l.dx * 0.5, y + (u + v) * l.dy * 0.5];
  c.strokeStyle = p.ground;
  c.lineWidth = Math.max(3, l.dx * 0.05);
  c.beginPath();
  if (i === 1 && l.marks > 0) {
    // A tick in a ring, lying the way the paper lies.
    c.save();
    c.lineWidth = Math.max(4, l.dx * 0.06);
    c.moveTo(...on(-0.4, 0.05));
    c.lineTo(...on(0.02, 0.42));
    c.lineTo(...on(0.34, -0.42));
    c.stroke();
    c.beginPath();
    c.ellipse(x, y, l.dx * 0.62, l.dy * 0.62, 0, 0, Math.PI * 2);
    c.stroke();
    c.restore();
    return;
  }
  for (const [k, long] of [[-0.42, 1.15], [-0.08, 1.15], [0.26, 0.7]]) {
    c.moveTo(...on(-0.6, k));
    c.lineTo(...on(-0.6 + long, k));
  }
  c.stroke();
}

function dust(c: Ctx, p: Palette, l: PilesLay, x: number, y: number, s: number): void {
  const q = easeOut(s / 0.5);
  c.strokeStyle = p.text;
  c.lineCap = 'round';
  c.lineWidth = lerp(8, 0.5, q);
  c.beginPath();
  for (let k = 0; k < 10; k++) {
    const a = (k / 10) * Math.PI * 2 + 0.3;
    const [from, to] = [lerp(0.95, 1.5, q), lerp(1.05, 1.72, q)];
    c.moveTo(x + Math.cos(a) * l.dx * from, y + Math.sin(a) * l.dy * from - q * 12);
    c.lineTo(x + Math.cos(a) * l.dx * to, y + Math.sin(a) * l.dy * to - q * 14);
  }
  c.stroke();
}

/** A block, a neck and a knob, with one side in the light. */
function stamp(c: Ctx, p: Palette, x: number, y: number, size: number, squash: number, high: number): void {
  const [dx, dy, deep] = [size * 0.74, size * 0.74 * 0.36, size * 0.24];
  const [dark, light] = [p.text, mix(p.text, p.ground, 0.22)];
  // Its shadow on the paper gets darker as it comes.
  c.globalAlpha = 0.28 * (1 - clamp(high / (HOVER * 1.5)));
  c.fillStyle = p.ink;
  diamond(c, x, y + high + 4, dx * 1.06, dy * 1.06);
  c.fill();
  c.globalAlpha = 1;
  c.save();
  c.translate(x, y);
  c.scale(1 / squash, squash);
  // The pad, wet with ink, then the block on it.
  for (const [colour, from, to] of [[p.mark, 0, 7], [dark, 7, deep]] as const) {
    c.fillStyle = colour;
    c.beginPath();
    c.moveTo(-dx, -to); c.lineTo(-dx, -from); c.lineTo(0, dy - from); c.lineTo(0, dy - to); c.closePath();
    c.fill();
    c.fillStyle = colour === dark ? light : colour;
    c.beginPath();
    c.moveTo(dx, -to); c.lineTo(dx, -from); c.lineTo(0, dy - from); c.lineTo(0, dy - to); c.closePath();
    c.fill();
  }
  c.fillStyle = mix(p.text, p.ground, 0.1);
  diamond(c, 0, -deep, dx, dy);
  c.fill();
  // The neck, turned on a lathe.
  const [nw, nh] = [size * 0.17, size * 0.72];
  c.fillStyle = dark;
  c.beginPath();
  c.moveTo(-nw * 2.1, -deep);
  c.quadraticCurveTo(-nw * 0.8, -deep - nh * 0.22, -nw, -deep - nh);
  c.lineTo(nw, -deep - nh);
  c.quadraticCurveTo(nw * 0.8, -deep - nh * 0.22, nw * 2.1, -deep);
  c.ellipse(0, -deep, nw * 2.1, nw * 0.76, 0, 0, Math.PI);
  c.fill();
  c.fillStyle = light;
  c.beginPath();
  c.moveTo(nw * 0.2, -deep + 4);
  c.quadraticCurveTo(nw * 0.36, -deep - nh * 0.3, nw * 0.5, -deep - nh);
  c.lineTo(nw, -deep - nh);
  c.quadraticCurveTo(nw * 0.8, -deep - nh * 0.22, nw * 2.1, -deep);
  c.closePath();
  c.fill();
  const r = size * 0.36;
  c.fillStyle = p.olive;
  c.beginPath();
  c.arc(0, -size * 1.32, r, 0, Math.PI * 2);
  c.fill();
  c.strokeStyle = p.leaf;
  c.lineWidth = r * 0.17;
  c.lineCap = 'round';
  c.beginPath();
  c.arc(0, -size * 1.32, r * 0.66, -Math.PI * 0.62, -Math.PI * 0.18);
  c.stroke();
  c.restore();
}
