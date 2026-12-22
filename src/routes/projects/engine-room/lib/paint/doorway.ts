// doorway.ts — the Native API in one picture. A phone that has been paired holds up its key,
// the door opens, and its request goes to the one room it is for. Anything else throws its
// request at a shut door and gets it back. Rooms light up under the reader's pointer.
import type { Again, Ctx, Moment, Painting, Size } from '$lib/now/clock';
import { mix } from '$lib/now/brush';
import { bump, clamp, easeOut, lerp } from '$lib/now/maths';
import type { Palette } from '$lib/now/palette';
import { being, facing } from './beings';
import { blink, dot, ease, into, slab, solid, Spring, Ticker, type Frame, type Point } from './kit';
import { phone } from './knock';

export interface DoorwayData { mode: 'paired' | 'stranger' }
interface DoorwayLay { f: Frame; W: number; house: number; rooms: { x: number; y: number }[]; tick: Ticker; ajar: Spring; jolt: Spring; lit: number[]; look: Point; s: number }
const [H, FLOOR] = [450, 420];
const [ROOM_W, ROOM_H] = [112, 104];
const DOOR = { w: 158, h: 260 } as const;
const EVERY = 5;
/** Which room the request is for. */
const FOR = 4;
const HIT = 1.5;

/** Where the request is `s` seconds after it is sent, 0..1 along its way, how high it has gone, and how far round. */
export function request(s: number, paired: boolean): { q: number; up: number; turn: number; in: number } {
  if (paired) {
    const [walk, inside] = [easeOut((s - 0.5) / 0.9), easeOut((s - 1.9) / 1)];
    return { q: walk, up: Math.sin(clamp(walk) * Math.PI) * 26 + Math.sin(inside * Math.PI) * 18, turn: Math.sin(s * 5) * 0.05, in: inside };
  }
  const out = clamp((s - 0.9) / (HIT - 0.9)) ** 1.6;
  if (s < HIT) return { q: out, up: 30 * Math.sin(out * Math.PI), turn: out * 0.3, in: 0 };
  // It comes back over their head, and lies there.
  const b = clamp((s - HIT) / 0.95);
  return { q: 1 - b * 0.62, up: Math.sin(b * Math.PI) * 120 - b * 118, turn: 0.3 - b * Math.PI * 2.15, in: 0 };
}

export const doorway: Painting<DoorwayData, DoorwayLay> = {
  lay(size, d, was, { small }) {
    const k = size.h / H;
    const W = size.w / k;
    const cols = small ? 2 : Math.max(3, Math.min(5, Math.floor((W * 0.5 - DOOR.w) / (ROOM_W + 22))));
    const inside = DOOR.w + 58 + cols * (ROOM_W + 22);
    const house = W - inside - (small ? 0 : 30);
    const rooms = Array.from({ length: cols * 2 }, (_, i) => ({ x: house + DOOR.w + 70 + (i % cols) * (ROOM_W + 22), y: 126 + Math.floor(i / cols) * (ROOM_H + 26) }));
    return { f: { k, x: 0, y: 0 }, W, house, rooms, tick: was?.tick ?? new Ticker(), ajar: was?.ajar ?? new Spring(0.03, 80, 13), jolt: was?.jolt ?? new Spring(0, 420, 12), lit: rooms.map((_, i) => was?.lit[i] ?? 0), look: was?.look ?? { x: 0.8, y: 0 }, s: was?.s ?? 0 };
  },
  paint(c: Ctx, _size: Size, l: DoorwayLay, m: Moment, d: DoorwayData): Again {
    const p = m.colours;
    const dt = l.tick.step(m);
    const at = m.still ? null : into(l.f, m.at);
    const paired = d.mode === 'paired';
    // A different visitor starts again from the beginning.
    const before = l.s;
    l.s = m.still ? (paired ? 3.4 : 3) : m.changed < 0.06 && m.age > 0.2 ? 0 : (l.s + dt) % EVERY;
    if (!paired && before < HIT && l.s >= HIT) l.jolt.v += 190;
    const s = l.s;
    const r = request(s, paired);
    const target = Math.min(FOR, l.rooms.length - 1);
    const visitor = { x: Math.max(156, l.house * 0.34), y: FLOOR };
    const door = { x: l.house + 44, y: FLOOR - DOOR.h };
    const ajar = m.still ? (paired ? 0.85 : 0) : l.ajar.to(paired && s > 1.05 && s < 3.4 ? 0.88 : 0, dt);
    const jolt = m.still ? 0 : l.jolt.to(0, dt);

    c.save();
    c.scale(l.f.k, l.f.k);
    slab(c, p.ink, l.house, 78, 6000, FLOOR - 78);
    solid(c, p.ink, [l.house - 38, 88], [l.house - 8, 42], [l.W + 2000, 42], [l.W + 2000, 88]);
    l.rooms.forEach((o, i) => {
      const over = at && at.x > o.x - 11 && at.x < o.x + ROOM_W + 11 && at.y > o.y - 13 && at.y < o.y + ROOM_H + 13;
      const come = paired && i === target ? clamp((r.in - 0.86) / 0.1) * (1 - easeOut((s - 4.5) / 0.4)) : 0;
      l.lit[i] = m.still ? come : ease(l.lit[i], Math.max(come, over ? 0.55 : 0), 12, dt);
      slab(c, mix(p.deep, p.orange, l.lit[i]), o.x, o.y, ROOM_W, ROOM_H);
      furniture(c, mix(p.ink, p.rust, l.lit[i] * 0.5), o, i);
    });
    slab(c, p.paper, door.x, door.y, DOOR.w, DOOR.h);
    const mail = envelopeAt(r, { x: visitor.x + 150, y: FLOOR - 176 }, { x: door.x - 34, y: FLOOR - 150 }, l.rooms[target]);
    // Inside, it goes behind the open leaf and in front of the rooms.
    if (r.in > 0) envelope(c, p, mail, r, paired && r.in >= 1 ? 1 - easeOut((s - 4.5) / 0.4) : 1);
    leaf(c, p, door, ajar, jolt);

    const face = { x: visitor.x, y: FLOOR - 240 };
    const want = at ? facing(face, at, 260) : facing(face, mail, 260);
    l.look = m.still ? { x: 0.9, y: 0 } : { x: ease(l.look.x, want.x, 10, dt), y: ease(l.look.y, want.y, 10, dt) };
    const lob = bump(s - (paired ? 0.5 : 0.9), 0.25);
    c.save();
    c.translate(visitor.x, FLOOR);
    c.rotate(m.still ? 0 : Math.sin(m.t * 1.1) * 0.012 + lob * 0.06);
    const open = m.still ? 1 : blink(m.t, 12);
    if (paired) {
      c.scale(0.94, 0.94);
      phone(c, p, { look: l.look, open, fist: lob, glad: clamp(r.in * 1.5), walk: null });
      key(c, p, m.still ? 0 : Math.sin(m.t * 1.6) * 0.09);
    } else {
      c.scale(1.45, 1.45);
      being(c, { tall: 176, shape: 1, fill: p.rust, eye: p.cream, look: l.look, open, squash: 1 + (m.still ? 0 : Math.sin(m.t * 2) * 0.015) - bump(s - HIT - 0.95, 0.2) * 0.12, arm: 0.2 + lob * 0.8, hat: true });
    }
    c.restore();
    if (r.in <= 0) envelope(c, p, mail, r, easeOut(s / 0.35) * (paired ? 1 : 1 - easeOut((s - 4.5) / 0.4)));
    slab(c, p.ink, -4000, FLOOR, 9000, 60);
    c.restore();
    return true;
  },
};

function envelopeAt(r: ReturnType<typeof request>, from: Point, to: Point, room?: Point): Point {
  const here = { x: lerp(from.x, to.x, r.q), y: lerp(from.y, to.y, r.q) - r.up };
  if (!room || r.in <= 0) return here;
  return { x: lerp(to.x, room.x + ROOM_W / 2, r.in), y: lerp(to.y, room.y + ROOM_H / 2, r.in) - r.up };
}
function envelope(c: Ctx, p: Palette, at: Point, r: ReturnType<typeof request>, how: number): void {
  if (how <= 0) return;
  c.save();
  c.translate(at.x, at.y);
  c.rotate(r.turn);
  const k = (1 - r.in * 0.12) * how;
  c.scale(k, k);
  slab(c, p.ink, -47, -33, 94, 66);
  slab(c, p.paper, -43, -29, 86, 58);
  solid(c, mix(p.paper, p.orange, 0.85), [-43, -29], [0, 8], [43, -29]);
  dot(c, p.burnt, 0, 5, 8);
  c.restore();
}
function key(c: Ctx, p: Palette, swing: number): void {
  c.save();
  c.translate(-112, -196);
  c.rotate(swing);
  c.strokeStyle = p.ink;
  c.lineWidth = 19;
  c.lineCap = 'round';
  c.beginPath();
  c.moveTo(38, 30);
  c.lineTo(4, 4);
  c.stroke();
  c.lineCap = 'butt';
  c.strokeStyle = p.burnt;
  c.lineWidth = 12;
  c.beginPath();
  c.arc(0, -32, 19, 0, Math.PI * 2);
  c.stroke();
  slab(c, p.burnt, -6, -110, 12, 62);
  slab(c, p.burnt, -24, -108, 20, 10);
  slab(c, p.burnt, -20, -90, 16, 10);
  dot(c, p.ink, 0, 2, 17);
  c.restore();
}
/** Enough in each for it to be a room. */
function furniture(c: Ctx, colour: string, o: Point, i: number): void {
  const [x, y, foot] = [o.x, o.y, o.y + ROOM_H];
  if (i % 4 === 0) { slab(c, colour, x + 18, foot - 34, 58, 7); slab(c, colour, x + 24, foot - 30, 6, 30); slab(c, colour, x + 64, foot - 30, 6, 30); slab(c, colour, x + 34, foot - 58, 26, 20); }
  else if (i % 4 === 1) for (const r of [0, 1, 2]) slab(c, colour, x + 16, y + 26 + r * 26, 80, 6);
  else if (i % 4 === 2) { slab(c, colour, x + 52, y, 5, 30); solid(c, colour, [x + 34, y + 48], [x + 44, y + 28], [x + 66, y + 28], [x + 76, y + 48]); }
  else { slab(c, colour, x + 20, foot - 40, 72, 28, 8); slab(c, colour, x + 20, foot - 58, 16, 46, 7); }
}
function leaf(c: Ctx, p: Palette, d: Point, ajar: number, jolt: number): void {
  const edge = d.x + DOOR.w * clamp(ajar) + jolt * 0.12;
  const w = d.x + DOOR.w - edge;
  const near = 22 * Math.sin(clamp(ajar) * Math.PI * 0.5);
  solid(c, p.burnt, [edge, d.y - near * 0.4], [d.x + DOOR.w, d.y], [d.x + DOOR.w, FLOOR], [edge, FLOOR]);
  for (const [a, b] of [[30, 104], [138, DOOR.h - 26]]) solid(c, p.rust, [edge + w * 0.18, d.y + a], [edge + w * 0.84, d.y + a], [edge + w * 0.84, d.y + b], [edge + w * 0.18, d.y + b]);
  dot(c, p.cream, edge + Math.max(7, w * 0.1), d.y + 122, 8);
}
