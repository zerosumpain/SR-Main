// queue.ts — everywhere an idea can come from, stood in line at the builder's back door with
// the idea in its hand. They fidget, look round, and shuffle up when the one in front does;
// they all look at the reader's pointer, and whoever is nearest hops and says who it is.
import type { Again, Ctx, Moment, Painting, Size } from '$lib/now/clock';
import { bump, clamp, easeOut, lerp, noise } from '$lib/now/maths';
import { being, eyeOn, facing } from './beings';
import { blink, dot, ease, fit, into, outOf, rod, say, slab, solid, Spring, Ticker, wander, type Frame, type Point } from './kit';

export interface QueueData {
  /** In the order they stand, the front one first. */
  people: { id: string; says: string }[];
}
interface One { x: number; y: number; s: number; tall: number; shape: number; fill: string; late: number; hat: boolean; hop: Spring; arm: number; look: Point; near: number }
interface QueueLay { f: Frame; W: number; tick: Ticker; ones: One[]; door: Spring; doorX: number; small: boolean }

const H = 430;
const FLOOR = 392;
const DOOR = { w: 150, h: 320, jamb: 20 } as const;
const PAINT = ['cream', 'leaf', 'pale', 'ink', 'paper'] as const;
/** Seconds between one shuffle up and the next. */
const EVERY = 7;

export const queue: Painting<QueueData, QueueLay> = {
  cuts: true,
  lay(size, d, was, { small }) {
    // On a phone they stand in two rows, or they would be a wall.
    const rows = small && d.people.length > 8 ? 2 : 1;
    const k = small ? size.h / 470 : size.h / H;
    const f: Frame = { k, x: 0, y: size.h - H * k };
    const W = size.w / k;
    const doorX = W - DOOR.w - DOOR.jamb * 2 - (small ? 14 : 34);
    const n = d.people.length;
    const front = Math.ceil(n / rows);
    const ones = d.people.map((p, i): One => {
      const back = i >= front;
      const j = back ? i - front : i;
      const count = back ? n - front : front;
      const s = small ? (back ? 0.62 : 0.8) : 1;
      const step = Math.min(102 * s, (doorX - 40 - 46 * s) / Math.max(1, count - 0.5));
      const old = was?.ones[i];
      return {
        x: doorX - 62 * s - j * step - (back ? step * 0.5 : 0), y: back ? -64 : 0, s,
        tall: 150 + noise(i, 5) * 108, shape: i % 5, fill: i ? PAINT[i % PAINT.length] : 'orange', late: noise(i, 6), hat: noise(i, 9) > 0.78,
        hop: old?.hop ?? new Spring(0, 210, 13), arm: old?.arm ?? 0, look: old?.look ?? { x: 0.5, y: 0 }, near: old?.near ?? 0,
      };
    });
    return { f, W, tick: was?.tick ?? new Ticker(), ones, door: was?.door ?? new Spring(0.12, 70, 11), doorX, small };
  },
  /** The lit doorway. */
  mark: (_s, l) => {
    const a = outOf(l.f, { x: l.doorX + DOOR.jamb, y: FLOOR - DOOR.h });
    return { x: a.x, y: a.y, w: DOOR.w * l.f.k, h: DOOR.h * l.f.k };
  },
  paint(c: Ctx, size: Size, l: QueueLay, m: Moment, d: QueueData): Again {
    const p = m.colours;
    const dt = l.tick.step(m);
    const at = m.still ? null : into(l.f, m.at);
    const leaving = clamp(m.out / 0.12);
    const beat = m.still ? -9 : (m.t % EVERY) - 0.6;
    const atDoor = at ? bump(at.x - (l.doorX + 90), 130) : 0;
    const ajar = lerp(l.door.to(Math.max(0.13 + bump(beat, 0.7) * 0.36, atDoor * 0.9), dt), 1, leaving);

    c.save();
    c.translate(l.f.x, l.f.y);
    c.scale(l.f.k, l.f.k);
    const up = -l.f.y / l.f.k;
    sky(c, l, m, up);
    // The yard, and the light that falls on it from the door.
    slab(c, p.ink, -20, FLOOR, l.W + 40, H - FLOOR + 20);
    const left = l.doorX + DOOR.jamb;
    solid(c, p.rust, [left, FLOOR], [left + DOOR.w * ajar, FLOOR], [left + DOOR.w * ajar - 60, H + 4], [left - 170 * ajar - 60, H + 4]);
    doorway(c, l, m, ajar);

    // Who is nearest the pointer, and only if it is near enough to be meant.
    let who = -1;
    if (at && leaving < 0.5) {
      let best = 1;
      l.ones.forEach((o, i) => {
        const far = Math.hypot((at.x - o.x) / (52 * o.s), (at.y - (FLOOR + o.y - o.tall * o.s * 0.5)) / (o.tall * o.s * 0.72));
        if (far < best) [best, who] = [far, i];
      });
    }
    const order = l.ones.map((_, i) => i).sort((a, b) => l.ones[a].y - l.ones[b].y || b - a);
    for (const i of order) {
      const o = l.ones[i];
      const fromLeft = m.still ? 1 : easeOut((m.age - i * 0.05) / 0.9);
      if (fromLeft <= 0) continue;
      o.near = ease(o.near, i === who ? 1 : 0, 12, dt);
      // The one in front takes half a step, then the next one sees that there is room.
      const mine = beat - i * 0.13;
      const moving = m.still || mine < 0 || mine > 1.3 ? 0 : Math.sin((mine / 1.3) * Math.PI);
      const step = moving * 15 * o.s;
      const idle = Math.floor(m.t / 2.6 + o.late * 7);
      const fidget = m.still ? 0 : noise(idle * 5 + i, 12) > 0.86 ? Math.sin(((m.t / 2.6 + o.late * 7) % 1) * Math.PI) : 0;
      const hop = o.hop.to(i === who ? 26 + Math.sin(m.t * 9) * 13 : fidget * 12, dt);
      const face = { x: o.x + step, y: FLOOR + o.y - o.tall * o.s * 0.75 };
      const roam = m.still ? { x: 0.5, y: 0 } : wander(m.t, i + 5);
      const want = at ? facing(face, at, 170) : { x: clamp(0.45 + roam.x * 0.75, -1, 1), y: roam.y * 0.5 };
      o.look = { x: ease(o.look.x, want.x, 11, dt), y: ease(o.look.y, want.y, 11, dt) };
      if (m.still) o.look = { x: 0.6, y: 0 };
      const landing = clamp(-o.hop.v / 900, -0.12, 0.2);
      c.save();
      c.translate(lerp(-120, o.x + step, fromLeft), FLOOR + o.y - Math.max(0, hop) * o.s);
      c.scale(o.s, o.s);
      const colour = p[o.fill as 'cream'];
      being(c, {
        tall: o.tall, shape: o.shape, fill: colour, eye: p[eyeOn(o.fill)], edge: p.ground, look: o.look,
        open: m.still ? 1 : blink(m.t, i + 2) * (1 + o.near * 0.28), squash: 1 + (m.still ? 0 : Math.sin(m.t * 1.7 + o.late * 9) * 0.012) + (hop > 1 ? landing + 0.03 : -Math.min(0, hop) * -0.012),
        lean: (moving * 0.05) + (m.still ? 0 : Math.sin(m.t * 0.9 + o.late * 20) * 0.014), walk: fromLeft < 1 ? m.age * 13 + i : moving > 0.02 ? mine * 11 : null,
        arm: 0.12 + o.near * 0.95 + fidget * 0.3, holds: 'idea', hat: i > 0 && o.hat, paper: o.fill === 'cream' || o.fill === 'paper' ? p.orange : p.paper, ink: p.ink,
      });
      c.restore();
    }
    c.restore();
    if (who >= 0) {
      const o = l.ones[who];
      say(c, d.people[who].says, outOf(l.f, { x: o.x, y: FLOOR + o.y - (o.tall + (o.hat ? 34 : 0) + 52) * o.s }), size, { block: p.paper, words: p.ink });
    }
    return m.age < 3 || at || Math.abs(beat) < 3 ? true : 'calm';
  },
};

function sky(c: Ctx, l: QueueLay, m: Moment, up: number): void {
  const p = m.colours;
  const top = Math.max(up, -60);
  for (let i = 0; i < 16; i++) {
    const [x, y] = [noise(i, 51) * (l.doorX - 80), top + 14 + noise(i, 52) * 92];
    const lit = m.still ? 0.8 : 0.45 + 0.55 * Math.abs(Math.sin(m.t * (0.5 + noise(i, 53)) + i));
    const r = (2 + noise(i, 54) * 2.6) * lit;
    solid(c, p.cream, [x, y - r * 2], [x + r * 0.6, y - r * 0.6], [x + r * 2, y], [x + r * 0.6, y + r * 0.6], [x, y + r * 2], [x - r * 0.6, y + r * 0.6], [x - r * 2, y], [x - r * 0.6, y - r * 0.6]);
  }
  // A moon that rocks like a boat, and goes down as the poster is left.
  const [x, y] = [l.doorX - (l.small ? 34 : 92), top + 62 + m.out * 180];
  c.save();
  c.translate(x, y);
  c.rotate(-0.5 + (m.still ? 0 : Math.sin(m.t * 0.6) * 0.07));
  c.fillStyle = p.cream;
  c.beginPath();
  c.arc(0, 0, 44, -Math.PI * 0.5, Math.PI * 0.5);
  c.bezierCurveTo(30, 26, 30, -26, 0, -44);
  c.fill();
  c.restore();
}

function doorway(c: Ctx, l: QueueLay, m: Moment, ajar: number): void {
  const p = m.colours;
  const [x, y] = [l.doorX, FLOOR - DOOR.h];
  slab(c, p.ink, x, y - DOOR.jamb, DOOR.w + DOOR.jamb * 2, DOOR.h + DOOR.jamb);
  const left = x + DOOR.jamb;
  slab(c, p.orange, left, y, DOOR.w, DOOR.h);
  // Hung on the right, so it opens towards the queue. Its far edge is taller as it comes nearer.
  const edge = left + DOOR.w * ajar;
  const near = 26 * Math.sin(Math.min(1, ajar) * Math.PI * 0.5);
  if (DOOR.w * (1 - ajar) > 1) {
    solid(c, p.rust, [edge, y - 0], [left + DOOR.w, y], [left + DOOR.w, FLOOR], [edge, FLOOR]);
    c.save();
    c.beginPath();
    c.rect(edge, y, left + DOOR.w - edge, DOOR.h);
    c.clip();
    const w = DOOR.w * (1 - ajar);
    for (const [a, b] of [[0.07, 0.36], [0.44, 0.93]]) {
      solid(c, p.burnt, [edge + w * 0.17, y + DOOR.h * a + near * 0.2], [edge + w * 0.86, y + DOOR.h * a], [edge + w * 0.86, y + DOOR.h * b], [edge + w * 0.17, y + DOOR.h * b - near * 0.2]);
    }
    c.restore();
    dot(c, p.cream, edge + Math.max(5, w * 0.1), y + DOOR.h * 0.42, 6);
  }
  // A lamp over it that swings, with moths.
  const swing = m.still ? 0 : Math.sin(m.t * 1.4) * 0.06;
  c.save();
  c.translate(x + DOOR.w / 2 + DOOR.jamb, y - DOOR.jamb);
  c.rotate(swing);
  rod(c, p.ink, 5, [0, 0], [0, -16]);
  c.restore();
}
