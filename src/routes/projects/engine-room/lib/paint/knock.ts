// knock.ts — the app at the site's one door. The phone and the watch are on legs, they knock,
// and whoever is inside comes to see who it is. They all look at the reader's pointer; come
// near the door and it is opened.
import type { Again, Ctx, Moment, Painting, Size } from '$lib/now/clock';
import { mix } from '$lib/now/brush';
import { bump, clamp, easeOut, lerp } from '$lib/now/maths';
import type { Palette } from '$lib/now/palette';
import { facing } from './beings';
import { blink, dot, ease, fit, into, rod, slab, solid, Spring, Ticker, wander, type Frame, type Point } from './kit';

export interface KnockData { phones: number; watches: number }
interface KnockLay { f: Frame; tick: Ticker; ajar: Spring; crew: { kind: 'phone' | 'watch'; x: number; look: Point; hop: Spring }[] }
const [W, H, FLOOR] = [760, 640, 612];
const DOOR = { x: 486, y: 268, w: 178, h: FLOOR - 268 } as const;
/** Three raps, and then a wait for somebody to come. */
const EVERY = 6.4;
const RAPS = [0.5, 0.78, 1.06];
export const rap = (s: number): number => Math.max(0, ...RAPS.map((r) => bump(s - r, 0.1)));

export const knock: Painting<KnockData, KnockLay> = {
  lay(size, d, was) {
    const kinds = [...Array<'watch'>(d.watches).fill('watch'), ...Array<'phone'>(d.phones).fill('phone')];
    return {
      f: fit(size, W, H, 1, 1), tick: was?.tick ?? new Ticker(), ajar: was?.ajar ?? new Spring(0.04, 60, 11),
      crew: kinds.map((kind, i) => ({ kind, x: 350 - (kinds.length - 1 - i) * 196, look: was?.crew[i]?.look ?? { x: 0.7, y: 0 }, hop: was?.crew[i]?.hop ?? new Spring(0, 200, 12) })),
    };
  },
  paint(c: Ctx, _size: Size, l: KnockLay, m: Moment): Again {
    const p = m.colours;
    const dt = l.tick.step(m);
    const at = m.still ? null : into(l.f, m.at);
    const s = m.still ? 3 : m.t % EVERY;
    const atDoor = at ? bump(at.x - DOOR.x - DOOR.w / 2, 190) * clamp((at.y - 160) / 90) : 0;
    const answered = clamp(easeOut((s - 1.9) / 0.5)) * (1 - easeOut((s - 4.9) / 0.5));
    const ajar = m.still ? 0.4 : l.ajar.to(Math.max(answered * 0.4, atDoor * 0.86), dt);

    c.save();
    c.translate(l.f.x, l.f.y);
    c.scale(l.f.k, l.f.k);
    house(c, p, l, m, at, ajar, s);
    for (const [i, o] of l.crew.entries()) {
      const up = m.still ? 1 : easeOut((m.age - 0.2 - i * 0.18) / 0.8);
      const face = { x: o.x, y: FLOOR - (o.kind === 'phone' ? 250 : 130) };
      const want = at ? facing(face, at, 200) : ajar > 0.2 ? { x: 1, y: -0.1 } : i === l.crew.length - 1 ? { x: 0.8, y: 0 } : wander(m.t, i + 3);
      o.look = m.still ? { x: 0.8, y: 0 } : { x: ease(o.look.x, want.x, 11, dt), y: ease(o.look.y, want.y, 11, dt) };
      const near = at ? bump(Math.hypot((at.x - o.x) / 90, (at.y - face.y) / 170), 1) : 0;
      const hop = m.still ? 0 : Math.max(0, o.hop.to(near * (30 + Math.sin(m.t * 9) * 14) + (o.kind === 'watch' && answered > 0.5 ? Math.abs(Math.sin(m.t * 7)) * 20 : 0), dt));
      c.save();
      c.translate(o.x - (1 - up) * 700, FLOOR - hop);
      c.rotate((up < 1 ? Math.sin(m.age * 14) * 0.05 : 0) + (m.still ? 0 : Math.sin(m.t * 1.1 + i) * 0.012));
      if (o.kind === 'phone') phone(c, p, { look: o.look, open: m.still ? 1 : blink(m.t, i + 11), fist: m.still ? 0 : rap(s), glad: answered, walk: up < 1 ? m.age * 14 : null });
      else watch(c, p, { look: o.look, open: m.still ? 1 : blink(m.t, i + 15), beat: m.still ? 0 : bump((m.t % 1.1) - 0.2, 0.18), walk: up < 1 ? m.age * 16 : null });
      c.restore();
    }
    slab(c, p.ink, -4000, FLOOR, 9000, 60);
    c.restore();
    return true;
  },
};

interface Creature { look: Point; open: number; walk: number | null }
function legs(c: Ctx, colour: string, wide: number, long: number, thick: number, walk: number | null): void {
  for (const s of [-1, 1]) {
    const a = walk === null ? 0 : walk + (s > 0 ? Math.PI : 0);
    const [x, y] = [s * wide + (walk === null ? 0 : Math.sin(a) * 18), walk === null ? 0 : -Math.max(0, Math.cos(a)) * 14];
    rod(c, colour, thick, [s * wide, -long - 6], [x, y]);
    slab(c, colour, x - thick / 2, y - 9, thick * 1.5, 9);
  }
}
/** The phone. Its screen is its face. Its feet are at 0, 0. */
export function phone(c: Ctx, p: Palette, o: Creature & { fist: number; glad: number }): void {
  legs(c, p.ink, 34, 46, 20, o.walk);
  slab(c, p.ink, 78, -262, 9, 44, 3);
  slab(c, p.ink, -82, -342, 164, 300, 28);
  slab(c, p.cream, -68, -328, 136, 260, 17);
  slab(c, p.ink, -22, -322, 44, 12, 6);
  const [ex, ey] = [o.look.x * 24, -248 + o.look.y * 15];
  c.fillStyle = p.ink;
  for (const s of [-1, 1]) {
    c.beginPath();
    c.ellipse(ex + s * 19, ey, 13, Math.max(1.6, 13 * o.open), 0, 0, Math.PI * 2);
    c.fill();
  }
  // Pleased when it is let in.
  c.strokeStyle = p.ink;
  c.lineWidth = 9;
  c.lineCap = 'round';
  c.beginPath();
  c.moveTo(ex - 17, ey + 42);
  c.quadraticCurveTo(ex, ey + 42 + o.glad * 22, ex + 17, ey + 42);
  c.stroke();
  // The tabs along the bottom of it.
  for (let i = 0; i < 4; i++) dot(c, i === 1 ? p.orange : mix(p.cream, p.ink, 0.28), -42 + i * 28, -90, 7);
  const hand: [number, number] = [116 + o.fist * 26, -178 - o.fist * 4];
  rod(c, p.ink, 19, [74, -164], hand);
  c.lineCap = 'butt';
  dot(c, p.ink, hand[0] + 4, hand[1], 20);
}
export function watch(c: Ctx, p: Palette, o: Creature & { beat: number }): void {
  legs(c, p.ink, 18, 36, 16, o.walk);
  solid(c, p.burnt, [-32, -76], [32, -76], [26, -28], [-26, -28]);
  solid(c, p.burnt, [-26, -226], [26, -226], [32, -166], [-32, -166]);
  for (const y of [-212, -196]) dot(c, p.rust, 0, y, 4);
  slab(c, p.ink, 56, -134, 9, 26, 3);
  slab(c, p.ink, -60, -184, 120, 120, 30);
  const [ex, ey] = [o.look.x * 17, -134 + o.look.y * 11];
  c.fillStyle = p.cream;
  for (const s of [-1, 1]) {
    c.beginPath();
    c.ellipse(ex + s * 15, ey, 11, Math.max(1.4, 11 * o.open), 0, 0, Math.PI * 2);
    c.fill();
  }
  // It has a pulse to show.
  c.strokeStyle = p.orange;
  c.lineWidth = 5;
  c.lineJoin = 'round';
  c.beginPath();
  for (const [i, [x, y]] of ([[-36, 0], [-14, 0], [-6, -16], [5, 12], [12, 0], [36, 0]] as const).entries()) (i ? c.lineTo(x, -92 + y * o.beat) : c.moveTo(x, -92 + y * o.beat));
  c.stroke();
}

function house(c: Ctx, p: Palette, l: KnockLay, m: Moment, at: Point | null, ajar: number, s: number): void {
  slab(c, p.ink, 440, 84, 5000, FLOOR - 84);
  solid(c, p.ink, [404, 92], [430, 50], [5000, 50], [5000, 92]);
  for (let i = 0; i < 4; i++) {
    const x = 484 + i * 106;
    const lit = i !== 2 || m.still || Math.sin(m.t * 0.7) > -0.4;
    slab(c, lit ? p.orange : p.rust, x, 130, 70, 86);
    slab(c, p.ink, x + 32, 130, 6, 86);
    slab(c, p.ink, x, 168, 70, 6);
  }
  const { x, y, w, h } = DOOR;
  slab(c, p.paper, x, y, w, h);
  // Whoever lives there, looking round the door.
  c.save();
  c.beginPath();
  c.rect(x, y, w, h);
  c.clip();
  const peep = clamp((ajar - 0.12) / 0.26);
  const face = { x: x + 52, y: y + 120 };
  const look = at ? facing(face, at, 220) : { x: -0.9, y: 0.1 };
  const bx = lerp(x - 80, x + 46, easeOut(peep));
  slab(c, p.petrol, bx - 46, y + 74, 92, h, 46);
  c.fillStyle = p.cream;
  const open = m.still ? 1 : blink(m.t, 27);
  for (const k of [-1, 1]) {
    c.beginPath();
    c.ellipse(bx + k * 13 + look.x * 15, y + 124 + look.y * 9, 9, Math.max(1.2, 9 * open), 0, 0, Math.PI * 2);
    c.fill();
  }
  c.restore();
  // Hung on the right, and it shakes when it is knocked on.
  const jolt = m.still ? 0 : rap(s) * (ajar < 0.15 ? 3 : 0);
  const edge = x + w * clamp(ajar, 0, 0.92) + jolt;
  const near = 24 * Math.sin(clamp(ajar) * Math.PI * 0.5);
  solid(c, p.petrol === p.ground ? p.deep : p.petrol, [edge, y - near * 0.4], [x + w, y], [x + w, FLOOR], [edge, FLOOR]);
  const dw = x + w - edge;
  solid(c, p.deep, [edge + dw * 0.2, y + 34 - near * 0.2], [edge + dw * 0.84, y + 34], [edge + dw * 0.84, y + 128], [edge + dw * 0.2, y + 128]);
  solid(c, p.deep, [edge + dw * 0.2, y + 176], [edge + dw * 0.84, y + 176], [edge + dw * 0.84, FLOOR - 26], [edge + dw * 0.2, FLOOR - 26]);
  dot(c, p.orange, edge + Math.max(8, dw * 0.1), y + 156, 9);
}
