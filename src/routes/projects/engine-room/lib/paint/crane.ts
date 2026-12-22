// crane.ts — the builder's yard: a crane whose load swings because it is hanging, bricks that
// are heavy, and one or two of the crew. The trolley follows the reader's pointer, and lets
// what it is carrying catch up. `yard` stands on the overview, `wall` on the Build hub.
import type { Again, Ctx, Moment, Painting, Size } from '$lib/now/clock';
import { faces, mix } from '$lib/now/brush';
import { bump, clamp, easeOut, lerp, noise } from '$lib/now/maths';
import type { Palette } from '$lib/now/palette';
import { being, eyeOn, facing } from './beings';
import { blink, dot, ease, into, outOf, rod, slab, solid, Spring, Ticker, wrap, type Frame, type Point } from './kit';

/** Something on the end of a rope whose other end moves. */
export class Load {
  a = 0;
  v = 0;
  #x: number | null = null;
  #vx = 0;
  step(x: number, long: number, dt: number): number {
    if (this.#x === null || !dt) { this.#x = x; return this.a; }
    const vx = (x - this.#x) / dt;
    const push = clamp((vx - this.#vx) / dt, -9000, 9000);
    [this.#x, this.#vx] = [x, lerp(this.#vx, vx, 0.5)];
    const L = Math.max(40, long);
    for (let left = dt; left > 0; left -= 0.008) {
      const s = Math.min(left, 0.008);
      this.v += (-(1500 / L) * Math.sin(this.a) - (push / L) * 0.3 * Math.cos(this.a) - this.v * 0.85) * s;
      this.a = clamp(this.a + this.v * s, -0.58, 0.58);
    }
    return this.a;
  }
}

interface Rig { trolley: Spring; rope: Spring; load: Load; tick: Ticker }
const rig = (was?: Rig | null, x = 0): Rig => ({ trolley: was?.trolley ?? new Spring(x, 26, 9), rope: was?.rope ?? new Spring(90, 40, 10), load: was?.load ?? new Load(), tick: was?.tick ?? new Ticker() });

/** A girder with its bracing. */
function girder(c: Ctx, colour: string, x0: number, y0: number, x1: number, y1: number, deep: number): void {
  const flat = Math.abs(x1 - x0) >= Math.abs(y1 - y0);
  const long = flat ? x1 - x0 : y1 - y0;
  const n = Math.max(1, Math.round(Math.abs(long) / (deep * 1.15)));
  c.lineJoin = 'round';
  const at = (i: number, far: boolean): [number, number] => (flat ? [x0 + (long * i) / n, y0 + (far ? deep : 0)] : [x0 + (far ? deep : 0), y0 + (long * i) / n]);
  const thick = Math.max(6, deep * 0.2);
  rod(c, colour, thick, at(0, false), at(n, false));
  rod(c, colour, thick, at(0, true), at(n, true));
  rod(c, colour, thick * 0.62, ...Array.from({ length: n + 1 }, (_, i) => at(i, i % 2 === 1)));
}

/** A brick, with the light on its top edge and a hollow in its face. */
export function brick(c: Ctx, p: Palette, fill: string, x: number, y: number, w: number, h: number): void {
  const [ink, lit] = [p[fill as 'ink'], mix(p[fill as 'ink'], fill === 'paper' ? p.ink : p.cream, fill === 'paper' ? 0.14 : 0.2)];
  slab(c, ink, x, y, w, h);
  if (h < 9) return;
  slab(c, lit, x, y, w, Math.max(2, h * 0.11));
  if (w > 26) slab(c, lit, x + w * 0.24, y + h * 0.42, w * 0.52, Math.max(2, h * 0.16));
}

interface Hung { x: number; y: number; a: number }
/** The trolley, its rope and hook. Returns where the hook is, and which way it hangs. */
function hang(c: Ctx, p: Palette, x: number, beam: number, long: number, a: number): Hung {
  slab(c, p.ink, x - 40, beam - 6, 80, 20, 4);
  for (const w of [-26, 26]) dot(c, p.ink, x + w, beam + 16, 10);
  const [hx, hy] = [x + Math.sin(a) * long, beam + 10 + Math.cos(a) * long];
  rod(c, p.ink, 5, [x - 9, beam + 10], [hx - 7, hy]);
  rod(c, p.ink, 5, [x + 9, beam + 10], [hx + 7, hy]);
  return { x: hx, y: hy, a };
}
function hook(c: Ctx, p: Palette, h: Hung, r: number, wide: number, loose = false): void {
  c.save();
  c.translate(h.x, h.y);
  c.rotate(-h.a);
  // The ball is what the next poster is cut from: once that has begun, only its ring is left.
  dot(c, p.ink, 0, 0, loose ? 9 : r + 6);
  if (!loose) dot(c, p.pale, 0, 0, r);
  else rod(c, p.ink, 6, [0, 0], [0, r]);
  if (wide) {
    rod(c, p.ink, 5, [0, r], [-wide / 2 + 6, r + 26]);
    rod(c, p.ink, 5, [0, r], [wide / 2 - 6, r + 26]);
  }
  c.restore();
}

export interface YardData {
  /** Left to right. Null when the count isn't answering. */
  lanes: { id: string; name: string; n: number | null }[];
  /** Which of them is up on the crane. */
  lifting: string;
}
interface Stack { x: number; n: number; across: number; w: number; h: number; rows: number; name: string; count: number | null }
interface YardLay extends Rig { f: Frame; W: number; stacks: Stack[]; hookLane: number; crew: { look: Point; duck: number }[]; small: boolean }
const H = 470;
const BEAM = 58;
const LEFT_PAD = 26;

export const yard: Painting<YardData, YardLay> = {
  cuts: true,
  lay(size, d, was, { small }) {
    const k = size.h / H;
    const f: Frame = { k, x: 0, y: 0 };
    const W = size.w / k;
    const mast = small ? 74 : 210;
    const room = (W - mast - LEFT_PAD) / Math.max(1, d.lanes.length);
    const wide = Math.min(room * 0.84, 190);
    const stacks = d.lanes.map((s, i): Stack => {
      const n = Math.min(s.n ?? 0, 1500);
      // Two side by side, and more and smaller ones once a stack would reach the crane.
      const across = n <= 12 ? 2 : Math.ceil(Math.sqrt(n / 1.35));
      const w = wide / across;
      return { x: LEFT_PAD + room * (i + 0.5), n, across, w, h: Math.min(w * 0.46, 42), rows: Math.ceil(n / across), name: s.name, count: s.n };
    });
    const hookLane = Math.max(0, d.lanes.findIndex((s) => s.id === d.lifting));
    const r = rig(was, stacks[hookLane]?.x ?? 0);
    if (!was) r.rope.set(88);
    return { ...r, f, W, stacks, hookLane, crew: was?.crew ?? [{ look: { x: 0, y: 0 }, duck: 0 }, { look: { x: 0, y: 0 }, duck: 0 }], small };
  },
  /** The ball over the hook, where it hangs when it is left alone. */
  mark(_s, l) {
    const s = l.stacks[l.hookLane];
    const a = outOf(l.f, { x: s?.x ?? l.W / 2, y: BEAM + 10 + 88 });
    const r = 23 * l.f.k;
    return { x: a.x - r, y: a.y - r, w: r * 2, h: r * 2 };
  },
  paint(c: Ctx, _size: Size, l: YardLay, m: Moment): Again {
    const p = m.colours;
    const dt = l.tick.step(m);
    const GROUND = H - (l.small ? 96 : 104);
    const calm = clamp(m.out / 0.025);
    const at = m.still || calm === 1 ? null : into(l.f, m.at);
    const home = l.stacks[l.hookLane];
    const [first, last] = [l.stacks[0]?.x ?? 0, l.stacks[l.stacks.length - 1]?.x ?? l.W];
    // What it is carrying: the ones being built now.
    const cargo = home;
    const cargoW = cargo ? cargo.across * cargo.w : 0;
    const cargoH = cargo ? cargo.rows * cargo.h : 0;
    const wantX = at ? clamp(at.x, first - 20, last + 20) : (home?.x ?? 0) + (m.still ? 0 : Math.sin(m.t * 0.42) * 46);
    const under = Math.max(0, ...l.stacks.map((s, i) => (i !== l.hookLane && Math.abs(s.x - wantX) < s.across * s.w * 0.5 + cargoW * 0.6 ? s.rows * s.h : 0)));
    const most = Math.max(34, GROUND - BEAM - under - cargoH - 92);
    const wantL = clamp(at ? at.y - BEAM - 30 : 88 + (m.still ? 0 : Math.sin(m.t * 0.6) * 22), 34, most);
    const tx = lerp(m.still ? (home?.x ?? 0) : l.trolley.to(wantX, dt), home?.x ?? 0, calm);
    const long = lerp(m.still ? 88 : l.rope.to(wantL, dt), 88, calm);
    const swing = m.still ? 0 : l.load.step(tx, long, dt) * (1 - calm);

    c.save();
    c.scale(l.f.k, l.f.k);
    // The beam goes off to the left, and the mast stands on the right.
    const mast = l.W - (l.small ? 46 : 150);
    girder(c, p.ink, -40, BEAM - 38, mast + (l.small ? 60 : 110), BEAM - 38, 32);
    girder(c, p.ink, mast, BEAM, mast, GROUND, l.small ? 24 : 38);
    if (!l.small) {
      slab(c, p.ink, mast + 62, BEAM - 10, 52, 74, 4);
      rod(c, p.ink, 8, [mast - 70, BEAM - 6], [mast, BEAM + 62]);
      solid(c, p.ink, [mast - 44, GROUND], [mast - 4, GROUND - 40], [mast + 42, GROUND - 40], [mast + 84, GROUND]);
      cab(c, p, m, mast - 22, BEAM + 72, { x: tx, y: BEAM + long }, at);
    }
    // The stacks, from the ground up; each brick drops in and settles.
    let i = 0;
    for (const [s, st] of l.stacks.entries()) {
      if (s === l.hookLane) continue;
      for (let b = 0; b < st.n; b++, i++) {
        const row = Math.floor(b / st.across);
        const fall = m.still ? 1 : easeOut((m.age - 0.1 - Math.min(1.6, b * 0.05) - s * 0.09) / 0.42);
        if (fall <= 0) continue;
        const x = st.x + ((b % st.across) - st.across / 2) * st.w + (row % 2 ? 3 : -2) + (noise(b, s + 3) - 0.5) * 3;
        const lift = at ? bump(Math.hypot(at.x - x - st.w / 2, at.y - (GROUND - row * st.h)), 90) * 5 * (row + 1) * 0.5 : 0;
        brick(c, p, noise(b, s + 60) > 0.6 ? 'rust' : 'ink', x + 1.5, GROUND - (row + 1) * st.h + 1.5 - (1 - fall) * 260 - Math.min(lift, 22), st.w - 3, st.h - 3);
      }
    }
    crew(c, l, m, dt, GROUND, { x: tx + Math.sin(swing) * long, y: BEAM + long + cargoH }, cargoW, at);

    const h = hang(c, p, tx, BEAM, long, swing);
    if (cargo && cargo.n) {
      c.save();
      c.translate(h.x, h.y);
      c.rotate(-swing * 1.15);
      slab(c, p.ink, -cargoW / 2 - 8, 23 + 26 + cargoH, cargoW + 16, 8);
      for (let b = 0; b < cargo.n; b++) brick(c, p, 'paper', ((b % cargo.across) - cargo.across / 2) * cargo.w + 1.5, 23 + 26 + (cargo.rows - 1 - Math.floor(b / cargo.across)) * cargo.h + 1.5, cargo.w - 3, cargo.h - 3);
      c.restore();
    }
    hook(c, p, h, 23, cargo?.n ? cargoW : 0, m.out > 0.05);

    // The ground is where the labels are painted: a count, and where those have got to.
    slab(c, p.ink, -20, GROUND, l.W + 40, H);
    c.textAlign = 'center';
    c.textBaseline = 'alphabetic';
    for (const st of l.stacks) {
      const big = Math.max(l.small ? 34 : 46, 20 / l.f.k);
      const px = Math.max(l.small ? 15 : 20, 12.5 / l.f.k);
      c.fillStyle = p.cream;
      c.font = `800 ${big}px ${faces(c).display}`;
      c.fillText(st.count === null ? '—' : String(st.count), st.x, GROUND + big + 2);
      c.font = `600 ${px}px ${faces(c).display}`;
      wrap(st.name, l.small ? 9 : 22).forEach((t, k) => c.fillText(t, st.x, GROUND + big + 6 + px * (1.05 + k * 1.1)));
    }
    c.restore();
    return true;
  },
};

/** Whoever drives it, watching what is on the hook. */
function cab(c: Ctx, p: Palette, m: Moment, x: number, y: number, load: Point, at: Point | null): void {
  slab(c, p.ink, x - 42, y, 84, 74, 6);
  slab(c, p.pale, x - 32, y + 10, 52, 44);
  c.save();
  c.beginPath();
  c.rect(x - 32, y + 10, 52, 44);
  c.clip();
  c.translate(x - 7, y + 82);
  c.scale(0.62, 0.62);
  being(c, { tall: 122, shape: 0, fill: p.orange, eye: p.ink, look: facing({ x, y: y + 30 }, at ?? load, 260), open: m.still ? 1 : blink(m.t, 61) });
  c.restore();
}

/** Two of the crew, who keep an eye on it, and duck when it comes over. */
function crew(c: Ctx, l: YardLay, m: Moment, dt: number, ground: number, load: Point, wide: number, at: Point | null): void {
  const p = m.colours;
  const free = l.stacks.map((s, i) => ({ s, i })).filter(({ i }) => i !== l.hookLane);
  const tallest = [...free].sort((a, b) => b.s.rows * b.s.h - a.s.rows * a.s.h)[0];
  const lowest = free[free.length - 1];
  const spots = [
    tallest && { x: tallest.s.x - tallest.s.w * 0.45, y: ground - tallest.s.rows * tallest.s.h, tall: 112, shape: 3, fill: 'petrol' },
    lowest && lowest !== tallest && !l.small && { x: lowest.s.x + lowest.s.across * lowest.s.w * 0.5 + 40, y: ground, tall: 128, shape: 2, fill: 'cream' },
  ];
  spots.forEach((o, i) => {
    if (!o) return;
    const was = l.crew[i];
    const up = m.still ? 1 : easeOut((m.age - 1.5 - i * 0.2) / 0.5);
    if (up <= 0) return;
    const over = bump(load.x - o.x, wide * 0.5 + 40) * clamp((load.y + 90 - (o.y - o.tall)) / 60);
    was.duck = m.still ? 0 : ease(was.duck, over, 12, dt);
    const to = facing({ x: o.x, y: o.y - o.tall }, at ?? load, 240);
    was.look = m.still ? { x: 0.5, y: -0.6 } : { x: ease(was.look.x, to.x, 9, dt), y: ease(was.look.y, to.y, 9, dt) };
    c.save();
    c.translate(o.x, o.y - (1 - up) * 60);
    c.scale(0.72, 0.72);
    being(c, { tall: o.tall, shape: o.shape, fill: p[o.fill as 'petrol'], eye: p[eyeOn(o.fill)], edge: p.ground, look: was.look, open: (m.still ? 1 : blink(m.t, 70 + i)) * (1 + was.duck * 0.3), squash: 1 - was.duck * 0.4 + (m.still ? 0 : Math.sin(m.t * 2 + i) * 0.015), arm: i ? 0.25 + bump((m.t % 6) - 3, 0.6) * 0.8 : 0.9 - was.duck * 0.7, hat: i === 1, paper: p.paper });
    c.restore();
  });
}

export interface WallData { /** Null when the count isn't answering: then there's no wall to draw. */ asked: number | null }
interface WallLay extends Rig { f: Frame; across: number; w: number; h: number; rows: number; look: Point; duck: number }
const [WW, WH, WGROUND, WLEFT] = [760, 660, 636, 26];

/** The Build hub: one brick for every feature asked for, one of the crew on top, and the next one coming. */
export const wall: Painting<WallData, WallLay> = {
  lay(size, d, was) {
    const k = Math.min(size.w / WW, size.h / WH);
    const n = Math.min(d.asked ?? 0, 2400);
    const across = Math.max(3, Math.ceil(Math.sqrt(n * 0.62)));
    const w = 430 / across;
    const h = w / 2.15;
    return { ...rig(was, 330), f: { k, x: size.w - WW * k, y: size.h - WH * k }, across, w, h, rows: Math.ceil(n / across), look: was?.look ?? { x: 0.5, y: -0.5 }, duck: was?.duck ?? 0 };
  },
  paint(c: Ctx, _size: Size, l: WallLay, m: Moment, d: WallData): Again {
    const p = m.colours;
    const dt = l.tick.step(m);
    const at = m.still ? null : into(l.f, m.at);
    const n = Math.min(d.asked ?? 0, 2400);
    const top = WGROUND - l.rows * l.h;
    const beam = 74;
    const most = Math.max(40, top - beam - l.h - 74);
    const tx = m.still ? 330 : l.trolley.to(at ? clamp(at.x, 60, 560) : 330 + Math.sin(m.t * 0.45) * 90, dt);
    const long = m.still ? Math.min(150, most) : l.rope.to(clamp(at ? at.y - beam - 40 : most * (0.62 + Math.sin(m.t * 0.7) * 0.25), 36, most), dt);
    const a = m.still ? 0 : l.load.step(tx, long, dt);
    c.save();
    c.translate(l.f.x, l.f.y);
    c.scale(l.f.k, l.f.k);
    const right = 612;
    girder(c, p.ink, 24, beam - 42, WW + 40, beam - 42, 36);
    girder(c, p.ink, right, beam, right, WGROUND, 42);
    slab(c, p.ink, right + 74, beam - 8, 58, 86, 4);
    rod(c, p.ink, 9, [right - 84, beam - 4], [right, beam + 78]);
    solid(c, p.ink, [right - 52, WGROUND], [right - 6, WGROUND - 50], [right + 48, WGROUND - 50], [right + 94, WGROUND]);
    cab(c, p, m, right - 24, beam + 92, { x: tx, y: beam + long }, at);
    for (let b = 0; b < n; b++) {
      const row = Math.floor(b / l.across);
      const fall = m.still ? 1 : easeOut((m.age - 0.1 - Math.min(1.5, b * (1.4 / Math.max(14, n)))) / 0.4);
      if (fall <= 0) break;
      const x = WLEFT + (b % l.across) * l.w + (row % 2 ? l.w / 2 : 0);
      const lift = at ? bump(Math.hypot(at.x - x - l.w / 2, at.y - (WGROUND - row * l.h)), 80) * 8 : 0;
      brick(c, p, noise(b, 3) > 0.62 ? 'rust' : 'ink', x + 2, WGROUND - (row + 1) * l.h + 2 - (1 - fall) * 420 - lift, l.w - 4, l.h - 4);
    }
    const load = { x: tx + Math.sin(a) * long, y: beam + long + l.h + 50 };
    const me = { x: 128, y: top };
    l.duck = m.still ? 0 : ease(l.duck, bump(load.x - me.x, l.w * 0.6 + 50) * clamp((load.y + 60 - (top - 150)) / 60), 12, dt);
    const to = facing({ x: me.x, y: top - 150 }, at ?? load, 260);
    l.look = m.still ? { x: 0.6, y: -0.5 } : { x: ease(l.look.x, to.x, 9, dt), y: ease(l.look.y, to.y, 9, dt) };
    const up = m.still ? 1 : easeOut((m.age - 1.4) / 0.5);
    if (up > 0) {
      c.save();
      c.translate(me.x, me.y - (1 - up) * 80);
      being(c, { tall: 158, shape: 3, fill: p.petrol, eye: p.cream, edge: p.ground, look: l.look, open: (m.still ? 1 : blink(m.t, 81)) * (1 + l.duck * 0.3), squash: 1 - l.duck * 0.42 + (m.still ? 0 : Math.sin(m.t * 2) * 0.014), arm: 0.55 + Math.sin(m.t * 3.2) * 0.28 - l.duck * 0.5, hat: true });
      c.restore();
    }
    const h = hang(c, p, tx, beam, long, a);
    c.save();
    c.translate(h.x, h.y);
    c.rotate(-a * 1.15);
    brick(c, p, 'paper', -l.w / 2 + 2, 22 + 26, l.w - 4, l.h - 4);
    c.restore();
    hook(c, p, h, 22, l.w - 4);
    slab(c, p.ink, -4000, WGROUND, 9000, 60);
    c.restore();
    return true;
  },
};
