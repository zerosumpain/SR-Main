// chain.ts — what stands between the workshop and the live site: a chain with a link for
// every check, hung from a wall to a house. It has weight. It sags, it swings when the
// reader's pointer brushes past, and when a link is snapped both ends fall to the ground and
// the lights in the house go out.
import type { Again, Ctx, Moment, Painting, Size } from '$lib/now/clock';
import { mix } from '$lib/now/brush';
import { bump, clamp, lerp } from '$lib/now/maths';
import { facing } from './beings';
import { blink, ease, slab, solid, Ticker, wander, type Point } from './kit';

export interface ChainData { n: number; /** Which link is broken, or -1. */ broken: number; selected: number }
interface Bit { x: number; y: number; px: number; py: number }
interface Hanging { bits: Bit[]; /** The two halves of the broken link, or null. */ halves: [Bit, Bit] | null }
interface ChainLay { k: number; W: number; hang: Hanging; tick: Ticker; from: Point; to: Point; long: number; last: Point | null; lamp: number; look: Point; broken: number }

const H = 330;
const FLOOR = 304;
const STEP = 1 / 120;
const bit = (x: number, y: number): Bit => ({ x, y, px: x, py: y });

/** One hundred-and-twentieth of a second of a chain with weight. */
export function pull(h: Hanging, broken: number, from: Point, to: Point, long: number, push?: (b: Bit) => void): void {
  const all = h.halves ? [...h.bits, ...h.halves] : h.bits;
  for (const b of all) {
    const [vx, vy] = [(b.x - b.px) * 0.994, (b.y - b.py) * 0.994];
    [b.px, b.py] = [b.x, b.y];
    b.x += vx;
    b.y += vy + 1500 * STEP * STEP;
    push?.(b);
  }
  const tie = (a: Bit, b: Bit, far: number) => {
    const [dx, dy] = [b.x - a.x, b.y - a.y];
    const d = Math.hypot(dx, dy) || 0.001;
    const s = ((d - far) / d) * 0.5;
    a.x += dx * s; a.y += dy * s;
    b.x -= dx * s; b.y -= dy * s;
  };
  for (let i = 0; i < 16; i++) {
    for (let j = 0; j < h.bits.length - 1; j++) if (j !== broken) tie(h.bits[j], h.bits[j + 1], long);
    if (h.halves) {
      tie(h.bits[broken], h.halves[0], long * 0.62);
      tie(h.halves[1], h.bits[broken + 1], long * 0.62);
    }
    for (const b of all) if (b.y > FLOOR - 12) { b.y = FLOOR - 12; b.px = lerp(b.px, b.x, 0.3); }
    Object.assign(h.bits[0], from);
    Object.assign(h.bits[h.bits.length - 1], to);
  }
}

/** Straight between its ends, and then left alone until it has stopped. */
export function settled(n: number, broken: number, from: Point, to: Point, long: number): Hanging {
  const at = (i: number) => bit(lerp(from.x, to.x, i / n), lerp(from.y, to.y, i / n));
  const h: Hanging = { bits: Array.from({ length: n + 1 }, (_, i) => at(i)), halves: broken >= 0 ? [at(broken + 0.5), at(broken + 0.5)] : null };
  for (let i = 0; i < 420; i++) {
    pull(h, broken, from, to, long);
    for (const b of [...h.bits, ...(h.halves ?? [])]) [b.px, b.py] = [lerp(b.px, b.x, 0.06), lerp(b.py, b.y, 0.06)];
  }
  return h;
}

export const chain: Painting<ChainData, ChainLay> = {
  lay(size, d, was, { small }) {
    const k = size.h / H;
    const W = size.w / k;
    const house = small ? 150 : 190;
    const from = { x: 44, y: 104 };
    const to = { x: W - house - 26, y: 104 };
    // A little longer than it needs to be, or it could not hang.
    const long = ((to.x - from.x) * 1.045) / Math.max(1, d.n);
    const same = was && was.W === W && was.hang.bits.length === d.n + 1;
    let hang = same ? was.hang : settled(d.n, d.broken, from, to, long);
    if (same && was.broken !== d.broken) {
      const b = hang.bits;
      if (d.broken >= 0) {
        const mid = (s: number) => bit(lerp(b[d.broken].x, b[d.broken + 1].x, 0.5) + s, lerp(b[d.broken].y, b[d.broken + 1].y, 0.5));
        const halves: [Bit, Bit] = [mid(-3), mid(3)];
        // It goes with a bang.
        halves[0].px += 5; halves[0].py += 5; halves[1].px -= 6; halves[1].py += 7;
        hang = { ...hang, halves };
      } else hang = { ...hang, halves: null };
    }
    return { k, W, hang, tick: was?.tick ?? new Ticker(), from, to, long, last: null, lamp: was?.lamp ?? (d.broken < 0 ? 1 : 0), look: was?.look ?? { x: 0, y: 0 }, broken: d.broken };
  },
  paint(c: Ctx, _size: Size, l: ChainLay, m: Moment, d: ChainData): Again {
    const p = m.colours;
    const dt = l.tick.step(m);
    const at = !m.still && m.at ? { x: m.at.x / l.k, y: m.at.y / l.k } : null;
    if (m.still) l.hang = settled(d.n, d.broken, l.from, l.to, l.long);
    else {
      // Whatever the pointer passes through goes some of the way with it.
      const moved = at && l.last ? { x: clamp(at.x - l.last.x, -40, 40), y: clamp(at.y - l.last.y, -40, 40) } : null;
      const steps = Math.round(dt / STEP);
      const push = moved && at && steps ? (b: Bit) => {
        const near = bump(Math.hypot(at.x - b.x, at.y - b.y), l.long * 0.9 + 30) * 0.11;
        b.x += (moved.x * near) / steps;
        b.y += (moved.y * near) / steps;
      } : undefined;
      const air = Math.sin(m.t * 0.8) * 0.0016;
      for (let i = 0; i < steps; i++) pull(l.hang, d.broken, l.from, l.to, l.long, (b) => { b.x += air; push?.(b); });
    }
    l.last = at;
    const whole = d.broken < 0;
    l.lamp = m.still ? +whole : ease(l.lamp, +whole, whole ? 5 : 16, dt);

    c.save();
    c.scale(l.k, l.k);
    slab(c, p.ink, -4000, FLOOR, 9000, 60);
    slab(c, p.ink, 0, 0, 30, FLOOR);
    slab(c, p.ink, 26, l.from.y - 9, 20, 18, 4);
    house(c, l, m, at, dt);
    links(c, l, m, d);
    c.restore();
    return m.age < 2 || at || (m.changed < 5 && !m.still) ? true : 'calm';
  },
};

function links(c: Ctx, l: ChainLay, m: Moment, d: ChainData): void {
  const p = m.colours;
  const { bits, halves } = l.hang;
  const thick = clamp(l.long * 0.13, 7, 23);
  const deep = clamp(l.long * 0.42, 19, 76);
  const colour = (j: number) => (j === d.selected ? p.ink : d.broken >= 0 && j > d.broken ? mix(p.ground, p.ink, 0.42) : p.paper);
  const one = (a: Point, b: Point, j: number, half: -1 | 0 | 1) => {
    const long = Math.hypot(b.x - a.x, b.y - a.y);
    c.save();
    c.translate((a.x + b.x) / 2, (a.y + b.y) / 2);
    c.rotate(Math.atan2(b.y - a.y, b.x - a.x));
    const w = long + thick * 1.7;
    c.lineWidth = thick;
    c.strokeStyle = colour(j);
    c.fillStyle = colour(j);
    // Every other one is seen from its edge, as they are in a chain.
    if (j % 2 && !half) {
      c.beginPath();
      c.roundRect(-w / 2 - 3, -thick * 0.9 - 3, w + 6, thick * 1.8 + 6, thick);
      c.fillStyle = p.ground;
      c.fill();
      slab(c, colour(j), -w / 2, -thick * 0.9, w, thick * 1.8, thick * 0.9);
      slab(c, mix(colour(j), j === d.selected ? p.cream : p.ink, 0.22), -w / 2 + thick, -thick * 0.18, w - thick * 2, thick * 0.36, 2);
    } else if (half) {
      // Half a link: open at the end that broke, and bent there.
      c.beginPath();
      const [x0, x1, r] = half < 0 ? [-w / 2 + thick / 2, w / 2, deep / 2 - thick / 2] : [w / 2 - thick / 2, -w / 2, deep / 2 - thick / 2];
      const s = half < 0 ? 1 : -1;
      c.moveTo(x1, -r - 5);
      c.lineTo(x0 + s * r, -r);
      c.arc(x0 + s * r, 0, r, -Math.PI / 2, Math.PI / 2, half < 0);
      c.lineTo(x1 - s * 7, r + 3);
      c.stroke();
    } else {
      c.beginPath();
      c.roundRect(-w / 2 + thick / 2, -deep / 2 + thick / 2, w - thick, deep - thick, deep / 2);
      c.stroke();
    }
    c.restore();
  };
  // The rings first, and then those that go through them.
  for (const odd of [0, 1]) for (let j = 0; j < d.n; j++) if (j % 2 === odd && j !== d.broken) one(bits[j], bits[j + 1], j, 0);
  if (halves && d.broken >= 0) {
    one(bits[d.broken], halves[0], d.broken, -1);
    one(halves[1], bits[d.broken + 1], d.broken, 1);
  }
}

/** The live site. Somebody is at home, and looks out. */
function house(c: Ctx, l: ChainLay, m: Moment, at: Point | null, dt: number): void {
  const p = m.colours;
  const x = l.to.x + 26;
  const w = l.W - x;
  slab(c, p.ink, l.to.x - 6, l.to.y - 9, 40, 18, 4);
  solid(c, p.ink, [x - 14, 92], [x + w / 2, 10], [l.W + 14, 92]);
  slab(c, p.ink, x, 86, w, FLOOR - 86);
  // The lights come on with a flicker, as they do.
  const lit = l.lamp > 0.05 && l.lamp < 0.92 && !m.still ? l.lamp * (Math.sin(m.t * 60) > 0 ? 1 : 0.35) : l.lamp;
  const glow = mix(p.rust, p.paper, lit);
  const pane = w * 0.29;
  const face = { x: x + w * 0.3, y: 150 };
  const want = at ? facing(face, at, 260) : m.still ? { x: -0.5, y: 0.2 } : wander(m.t, 9);
  l.look = m.still ? want : { x: ease(l.look.x, want.x, 10, dt), y: ease(l.look.y, want.y, 10, dt) };
  for (const [i, wx] of [w * 0.15, w * 0.56].entries()) {
    slab(c, glow, x + wx, 114, pane, 66);
    if (!i) {
      const open = m.still ? 1 : blink(m.t, 21);
      c.fillStyle = lit > 0.5 ? p.ink : p.cream;
      for (const side of [-1, 1]) {
        c.beginPath();
        c.ellipse(x + wx + pane / 2 + side * 8.5 + l.look.x * 9, 144 + l.look.y * 9, 6, Math.max(1, 6 * open), 0, 0, Math.PI * 2);
        c.fill();
      }
    }
    slab(c, p.ink, x + wx - 2, 180, pane + 4, 6);
  }
  slab(c, glow, x + w * 0.36, 212, w * 0.28, FLOOR - 212);
  slab(c, p.ink, x + w * 0.57, 256, 7, 7, 4);
}
