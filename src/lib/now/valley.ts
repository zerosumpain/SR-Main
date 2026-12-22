/**
 * The made-up valley: a sun with a ray for every day of its calendar, a ridge
 * for each generation, a lantern for each thing they invented and a hut for
 * each place they found. The two people in it walk about on the front ridge.
 */
import { disc, mix, shape } from './brush';
import type { Again, Ctx, Moment, Painting, Size } from './clock';
import type { Palette } from './palette';
import { smooth, span } from './cuts/cut';
import { clamp, easeOut, lerp, noise, tally } from './maths';

export interface ValleyData {
  day: number;
  generation: number | null;
  invented: number | null;
  places: number | null;
}
export const RAYS = 480;
export const RIDGES = 9;
export const LANTERNS = 60;
export const HUTS = 90;

interface Spot {
  x: number;
  y: number;
  z: number;
  id: number;
}
export interface ValleyLay {
  rays: number;
  /** Heights along each ridge, back to front, `STEPS` apart. */
  ridges: number[][];
  huts: Spot[][];
  lanterns: Spot[];
  sun: { x: number; y: number; r: number };
  /** When a cut last brought the sun here, if one ever did: it has risen, and need not again. */
  came?: number;
}
const STEPS = 72;
/** How much of the cut into the valley has gone by when the sun is in its place. The cut (./cuts/me) carries it until the very end. */
export const SUN_UP = 0.9;
/** How far down a hill still is, part of the way through the cut into the valley. Everything on it comes up with it. */
export const hillDown = (into: number, k: number): number => 190 * (1 - smooth(span(into, 0.1 + k * 0.012, 0.52 + k * 0.012)));
/** How far round and how far out a ray is, as parts of the sun. */
const rayAt = (i: number, rays: number) => ({ a: (i / rays) * Math.PI * 2 - Math.PI / 2, far: i % 7 ? 1.4 : 1.64 });
export const RAY_FROM = 1.13;
/** How thick the rays are on a sun this big. */
export const rayWide = (rays: number, r: number, small: boolean): number => clamp(((Math.PI * 2 * r * 1.3) / Math.max(1, rays)) * 0.5, small ? 0.8 : 1.1, 5);

export function layValley({ w, h }: Size, d: ValleyData, small: boolean): ValleyLay {
  // Nothing is said about generations unless they are known; three plain hills stand in.
  const ridges = Math.max(1, d.generation === null ? 3 : tally(d.generation, RIDGES).marks);
  const [first, last] = [h * (small ? 0.62 : 0.57), h * (small ? 0.83 : 0.75)];
  const lines = Array.from({ length: ridges }, (_, k) => {
    const base = ridges === 1 ? lerp(first, last, 0.35) : lerp(first, last, k / (ridges - 1));
    const amp = (small ? 24 : 44) * (1 - (k / ridges) * 0.45);
    const f = (1.1 + k * 0.37) * (small ? 0.6 : 1);
    return Array.from({ length: STEPS + 1 }, (_, i) => {
      const p = i / STEPS;
      return base + Math.sin(p * 6.28 * f + k * 2.1) * amp + Math.sin(p * 15 + k) * amp * 0.25;
    });
  });
  const homes = tally(d.places, small ? 45 : HUTS).marks;
  const huts = lines.map((line, k) => {
    const here = Math.floor(((k + 1) * homes) / ridges) - Math.floor((k * homes) / ridges);
    return Array.from({ length: here }, (_, i) => {
      const id = k * 100 + i;
      const p = clamp((i + 0.5 + (noise(id, 12) - 0.5) * 0.7) / here, 0.02, 0.98);
      return { x: p * w, y: line[Math.round(p * STEPS)] + 4, z: lerp(small ? 0.5 : 0.75, small ? 0.9 : 1.4, ridges === 1 ? 0.6 : k / (ridges - 1)), id };
    });
  });
  const lit = tally(d.invented, small ? 36 : LANTERNS).marks;
  const [top, bottom] = [h * (small ? 0.47 : 0.43), first - (small ? 26 : 18)];
  const across = Math.max(1, Math.ceil(Math.sqrt((lit * w) / Math.max(1, (bottom - top) * 2.2))));
  const lanterns = Array.from({ length: lit }, (_, i) => {
    const row = Math.floor(i / across);
    const rows = Math.max(1, Math.ceil(lit / across));
    return { x: w * clamp(((i % across) + 0.5 + (noise(i, 6) - 0.5) * 0.75) / Math.min(across, lit), 0.03, 0.97), y: lerp(top, bottom, (row + 0.5 + (noise(i, 7) - 0.5) * 0.8) / rows), z: (small ? 0.7 : 1.05) * (0.8 + noise(i, 8) * 0.45), id: i };
  });
  return { rays: tally(d.day, RAYS).marks, ridges: lines, huts, lanterns, sun: { x: w * (small ? 0.72 : 0.7), y: h * (small ? 0.52 : 0.47), r: small ? 66 : Math.min(120, h * 0.125) } };
}

export const valley: Painting<ValleyData, ValleyLay> = {
  cuts: true,
  lay: (size, d, was, m) => ({ ...layValley(size, d, m.small), came: was?.came }),
  // The sun, the end of every ray, and the hills from the back one to the front one with the huts on them.
  mark: ({ w }, { sun, rays, ridges, huts }) => ({
    x: sun.x - sun.r, y: sun.y - sun.r, w: sun.r * 2, h: sun.r * 2,
    spots: Array.from({ length: rays }, (_, i) => {
      const { a, far } = rayAt(i, rays);
      return { x: sun.x + Math.cos(a) * far * sun.r, y: sun.y + Math.sin(a) * far * sun.r, w: 0, h: 0 };
    }),
    lines: ridges.map((line) => line.map((y, i) => [(i / STEPS) * w, y] as const)),
    on: huts.map((row) => row.map((p) => ({ x: p.x, y: p.y, w: p.z, h: 0 }))),
  }),
  paint(x: Ctx, size: Size, lay: ValleyLay, m: Moment): Again {
    // The hills of the cut out of here have covered all of it (./cuts/valley).
    if (m.out > 0.45) return 'calm';
    const { w, h } = size;
    const c = m.colours;
    const t = m.still ? 0 : m.t;
    const cutting = m.into > 0 && m.into < 1;
    if (cutting) lay.came = t;
    const { came } = lay;
    const since = came === undefined ? t : t - came;
    const up = m.still || came !== undefined ? 1 : easeOut(m.age / 2.2);
    // On its way in the sun is somewhere else, and the cut has it. On the way out it goes down behind the hills.
    if (!cutting) sunrise(x, lay, lerp(h * 0.72, lay.sun.y, up) + smooth(span(m.out, 0, 0.42)) * h * 0.42, up, since, clamp(since / 2), c, m.small);
    for (const l of lay.lanterns) {
      const lift = m.still ? 1 : came !== undefined ? easeOut(span(m.into, SUN_UP - 0.04 + noise(l.id, 10) * 0.05, 1)) : easeOut((m.age - 0.6 - noise(l.id, 10) * 1.4) / 1.8);
      if (lift <= 0) continue;
      // At dusk they are let go, one after another.
      const off = span(m.out, 0.03 + noise(l.id, 11) * 0.12, 0.3 + noise(l.id, 11) * 0.12);
      if (off >= 1) continue;
      const y = l.y + (1 - lift) * h * 0.3 + Math.sin(t * 0.7 + l.id * 1.7) * 9 * l.z - off ** 1.6 * h * 0.5;
      x.globalAlpha = Math.min(1, lift * 1.6, (1 - off) * 3);
      lantern(x, l.x + Math.sin(t * 0.33 + l.id) * 7, y, l.z, Math.sin(t * 0.9 + l.id) * 0.1, 0.75 + 0.25 * Math.sin(t * 2.3 + l.id * 2), c);
    }
    x.globalAlpha = 1;
    lay.ridges.forEach((line, k) => {
      const deep = deepOf(k, lay.ridges.length);
      const land = mix(c.olive, c.ink, deep);
      const rise = m.still ? 0 : came !== undefined ? hillDown(m.into, k) : (1 - easeOut((m.age - k * 0.09) / 0.9)) * h * 0.25;
      for (const hut of lay.huts[k]) home(x, hut.x, hut.y + rise, hut.z, hut.id, t, deep, c);
      x.fillStyle = land;
      x.beginPath();
      x.moveTo(0, h);
      line.forEach((y, i) => x.lineTo((i / STEPS) * w, y + rise));
      x.lineTo(w, h);
      x.fill();
      if (k === Math.max(0, lay.ridges.length - 2)) for (const who of [0, 1]) person(x, line, w, rise, t, who, m.small ? 0.8 : 1.2, c);
    });
    return m.age < 3.4 ? true : 'calm';
  },
};

/** How dark hill `k` of `n` is, on the way from olive to ink. */
export const deepOf = (k: number, n: number): number => (n < 2 ? 0.4 : lerp(0.1, 0.86, k / (n - 1)));

/** `sway` is how much of the swell there is in the rays. */
function sunrise(x: Ctx, lay: ValleyLay, y: number, up: number, t: number, sway: number, c: Palette, small: boolean): void {
  const { x: sx, r } = lay.sun;
  x.save();
  x.translate(sx, y);
  x.rotate(t * 0.02);
  x.strokeStyle = c.mark;
  x.lineWidth = rayWide(lay.rays, r, small);
  // A gentle swell runs round the rays.
  x.beginPath();
  for (let i = 0; i < lay.rays; i++) {
    const { a, far: long } = rayAt(i, lay.rays);
    const far = r * (long + sway * 0.06 * Math.sin(a * 5 - t * 1.1)) * lerp(0.7, 1, up);
    x.moveTo(Math.cos(a) * r * RAY_FROM, Math.sin(a) * r * RAY_FROM);
    x.lineTo(Math.cos(a) * far, Math.sin(a) * far);
  }
  x.stroke();
  x.restore();
  x.fillStyle = c.mark;
  disc(x, sx, y, r);
}

function lantern(x: Ctx, X: number, Y: number, z: number, lean: number, glow: number, c: Palette): void {
  x.save();
  x.translate(X, Y);
  x.rotate(lean);
  x.scale(z, z);
  x.fillStyle = c.paper;
  shape(x, [-9, -12, 9, -12, 12, 8, 6, 15, -6, 15, -12, 8]);
  x.fillStyle = mix(c.orange, c.paper, 1 - glow);
  disc(x, 0, 6, 5);
  x.fillStyle = c.burnt;
  x.fillRect(-6, 15, 12, 4);
  x.restore();
}

/** No smoke if `t` is null. Not `lit`, and the lights are out as well. */
export function home(x: Ctx, X: number, Y: number, z: number, id: number, t: number | null, deep: number, c: Palette, lit = true): void {
  x.save();
  x.translate(X, Y);
  x.scale(z, z);
  if (t !== null && noise(id, 14) > 0.6) {
    x.fillStyle = c.cream;
    for (let k = 0; k < 3; k++) {
      const q = (t * 0.14 + k / 3 + noise(id, 15)) % 1;
      x.globalAlpha = 0.4 * (1 - q) * Math.min(1, q * 5);
      disc(x, 7 + Math.sin(q * 6 + id) * 4 + q * 10, -27 - q * 34, 2 + q * 5);
    }
    x.globalAlpha = 1;
  }
  x.fillStyle = mix(c.paper, c.ink, deep * 0.22);
  shape(x, [-11, 0, -11, -13, 0, -25, 11, -13, 11, 0]);
  x.fillStyle = c.burnt;
  shape(x, [-15, -11, 0, -28, 15, -11, 11, -9, 0, -21, -11, -9]);
  x.fillStyle = lit && noise(id, 16) > 0.5 ? c.orange : c.ink;
  x.fillRect(-3.5, -9, 7, 9);
  x.restore();
}

/** Off along the ridge and back again, each at their own speed. */
function person(x: Ctx, line: number[], w: number, rise: number, t: number, who: number, z: number, c: Palette): void {
  const lap = (t * (0.011 + who * 0.004) + 0.3 + who * 0.14) % 2;
  const p = 0.06 + 0.88 * (lap < 1 ? lap : 2 - lap);
  const i = Math.min(STEPS - 1, Math.floor(p * STEPS));
  const y = lerp(line[i], line[i + 1], p * STEPS - i) + rise;
  const stride = Math.sin(t * 5 + who * 2) * 4.5;
  x.save();
  x.translate(p * w, y);
  x.scale(z, z);
  x.strokeStyle = c.paper;
  x.lineCap = 'round';
  x.lineWidth = 3;
  x.beginPath();
  x.moveTo(0, -10);
  x.lineTo(stride, 1);
  x.moveTo(0, -10);
  x.lineTo(-stride, 1);
  x.stroke();
  x.fillStyle = who ? c.orange : c.paper;
  x.beginPath();
  x.roundRect(-4.5, -23, 9, 15, [4, 4, 1, 1]);
  x.fill();
  x.fillStyle = c.paper;
  disc(x, 0, -27.5, 4.2);
  x.restore();
}
