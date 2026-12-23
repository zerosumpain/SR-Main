/**
 * Every line ever written, printed one under the other on a strip and fed into
 * the sea. The depths are to scale with each other: the drawing is as deep as
 * the longer strip, down to the deepest place there is.
 *
 * It is drawn in slices, one canvas each, so only the water on screen costs
 * anything; everything is a function of the depth, so the slices meet.
 */
import { disc, mix, shape } from './brush';
import type { Pt } from './cuts/cut';
import type { Again, Ctx, Moment, Painting, Size } from './clock';
import { fade, type Palette } from './palette';
import { clamp, lerp, noise, whole } from './maths';

/** One line of 12 point type, in metres: 12/72 of an inch. */
export const LINE_M = 0.0254 / 6;
/** The Challenger Deep, to the nearest hundred metres. Surveys differ by a few tens. */
export const DEEPEST = 10_900;
export const SLICES = 4;

export const metresOf = (lines: number | null | undefined): number => whole(lines) * LINE_M;
export function depthWords(m: number): string {
  if (m < 1) return `${m > 0 ? Math.max(1, Math.round(m * 100)) : 0} cm`;
  return `${Math.round(m).toLocaleString('en-GB')} m`;
}
/** "8 kilometres" for a sentence. */
export function farWords(m: number): string {
  if (m < 1) return depthWords(m);
  if (m < 1000) return `${Math.round(m).toLocaleString('en-GB')} ${Math.round(m) === 1 ? 'metre' : 'metres'}`;
  const km = m < 9950 ? Math.round(m / 100) / 10 : Math.round(m / 1000);
  return `${km.toLocaleString('en-GB')} ${km === 1 ? 'kilometre' : 'kilometres'}`;
}

export type Creature = 'diver' | 'monster' | 'whale' | 'ship' | 'peak' | 'strip';
export interface Mark {
  m: number;
  says: string;
  art?: Creature;
}
/** Every one of these is a real depth or height; the page only shows the ones the strip gets past. */
const PLACES: (Mark & { first: number })[] = [
  { m: 40, says: 'As deep as you should go when you are only diving for fun.', art: 'diver', first: 5 },
  { m: 230, says: 'Loch Ness, at its deepest. No comment.', art: 'monster', first: 1 },
  { m: 1000, says: 'The last of the daylight gives up about here.', first: 6 },
  { m: 2000, says: 'Sperm whales have been followed down this far. Most of their dives stop well short.', art: 'whale', first: 2 },
  { m: 3800, says: 'The Titanic.', art: 'ship', first: 1 },
  { m: 4800, says: 'Mont Blanc, near enough, if you held it upside down by the feet.', art: 'peak', first: 3 },
  { m: 6000, says: 'The hadal zone starts, named after Hades. Still code.', first: 4 },
];

export interface Dive {
  /** How deep the drawing goes, in metres. */
  floor: number;
  /** Where each strip ends, 0..1 of the way down; null without that strip. */
  lines: number;
  tests: number | null;
  /** The strip is longer than the sea is deep. */
  over: number;
  marks: Placed[];
}
export interface Placed extends Mark {
  at: number;
  /** There is room for it on a phone too, where a note takes more lines. */
  small: boolean;
}
/** How close two notes may be, 0..1 of the drawing. */
const GAP = { wide: 0.055, small: 0.125 } as const;
/** What is on the way down. */
export function dive(lines: number, tests: number | null): Dive {
  const [long, short] = [metresOf(lines), tests === null ? null : metresOf(tests)];
  const floor = Math.min(DEEPEST, Math.max(long, short ?? 0));
  if (floor <= 0) return { floor: 0, lines: 0, tests: null, over: 0, marks: [] };
  const at = (m: number) => clamp(m / floor);
  const pick = (gap: number, first: number): Placed[] => {
    const kept: Placed[] = [];
    const room = (p: number) => p > first && p < 1 - gap * 1.25 - 0.03 && kept.every((k) => Math.abs(k.at - p) >= gap);
    if (short !== null && room(at(short))) kept.push({ m: short, at: at(short), says: '', art: 'strip', small: false });
    for (const p of PLACES.toSorted((a, b) => a.first - b.first || a.m - b.m)) if (room(at(p.m))) kept.push({ m: p.m, says: p.says, art: p.art, at: at(p.m), small: false });
    return kept;
  };
  const small = new Set(pick(GAP.small, 0.06).map((k) => k.m));
  // A phone gets fewer notes, never one the wide page has not got.
  const marks = pick(GAP.wide, 0.024).map((k) => ({ ...k, small: small.has(k.m) })).sort((a, b) => a.at - b.at);
  return { floor, lines: at(long), tests: short === null || short <= 0 ? null : at(short), over: Math.max(0, long - DEEPEST), marks };
}

/** The sea's own layers and how dark each is: sunlit, twilight, midnight, abyss, trench. */
export const LAYERS = [
  { m: 0, dark: 0.16 },
  { m: 200, dark: 0.34 },
  { m: 1000, dark: 0.56 },
  { m: 4000, dark: 0.78 },
  { m: 6000, dark: 0.96 },
] as const;

export interface SeaSlice {
  /** Which slice of `SLICES`, from the top. */
  i: number;
  floor: number;
  lines: number;
  tests: number | null;
}
/** Where the two strips hang, as shares of the width. The page's gauge uses the same ones. */
export const HANG = { wide: { lines: [0.67, 0.22], tests: [0.53, 0.11] }, small: { lines: [0.7, 0.25], tests: [0.545, 0.13] } } as const;
/** Sky above the water, with the pier in it, and room under the end of the strip, so the last line isn't on the floor. Shared with the page. */
export const AIR = { wide: 132, small: 92 } as const;
export const FOOT = 90;

/** How far the current pushes a strip sideways at depth `y`. Stiff where it is held, looser below. */
const drift = (y: number, t: number, reach: number): number =>
  reach * clamp((y - 80) / 500) * (Math.sin(y * 0.0062 - t * 0.55) * 0.72 + Math.sin(y * 0.0147 + t * 0.34) * 0.28);

/** The orange strip lands in one cut and widens into the next poster in another. It hangs like this for both, whatever the current was doing. */
const HELD = 4;
const smooth = (v: number): number => clamp(v) ** 2 * (3 - 2 * clamp(v));
const reachOf = (w: number, small: boolean): number => (small ? 7 : Math.min(26, w * 0.016));
const heldAt = (y: number, w: number, small: boolean): number => drift(y + 90, HELD, reachOf(w, small));
/** Up to here in the cut into this poster an arm of the spiral stands in for the orange strip (./cuts/agents). */
export const LANDED = 0.84;
/** And this far into the cut out of it, the strip hangs still and the page opens along its edges (./cuts/lines). */
export const SETTLED = 0.07;
/** How many points its torn end has. */
export const teethOf = (small: boolean): number => (small ? 7 : 11);

interface Printed {
  left: number;
  wide: number;
  from: number;
  to: number;
  end: number;
  small: boolean;
  paper: string;
  salt: number;
  /** How far the current has it, at a depth. */
  push: (y: number) => number;
}
function strip(x: Ctx, c: Palette, o: Printed & { /** How much of its shading is left: flat paper for a cut. */ round: number }): void {
  const { left, wide, from, to, end, push } = o;
  const last = Math.min(to + 30, end);
  if (last <= from) return;
  const STEP = 7;
  const there = x.globalAlpha;
  for (let k = 0, y = from - (from % STEP); y < last && k < 900; k++, y += STEP) {
    const b = Math.min(y + STEP + 0.6, last);
    const [p, q] = [push(y), push(b)];
    x.fillStyle = o.paper;
    shape(x, [left + p, y, left + wide + p, y, left + wide + q, b, left + q, b]);
    // It darkens where it turns away from the light, which is what makes it look like paper.
    const lean = clamp((q - p) * 0.09 * (STEP / Math.max(1, b - y)) + 0.03, 0, 0.22);
    x.globalAlpha = there * lean * o.round;
    x.fillStyle = c.ink;
    shape(x, [left + p, y, left + wide + p, y, left + wide + q, b, left + q, b]);
    x.globalAlpha = there;
  }
  print(x, c, o);
  if (end <= to + 30) {
    // Torn off by hand.
    const q = push(end);
    const teeth = teethOf(o.small);
    const jag = [left + q, end - 1];
    for (let i = 0; i <= teeth; i++) jag.push(left + q + (wide * i) / teeth, end + (i % 2 ? 15 : 2));
    jag.push(left + q + wide, end - 1);
    x.fillStyle = mix(o.paper, c.ink, clamp((push(end) - push(end - STEP)) * 0.09 + 0.03, 0, 0.22) * o.round);
    shape(x, jag);
  }
}
/** What is printed on it. */
function print(x: Ctx, c: Palette, o: Printed): void {
  const { left, wide, from, to, end, push } = o;
  const last = Math.min(to + 30, end);
  // A made-up pattern of line lengths. It is not real code, and it isn't meant to be read.
  const row = o.small ? 12 : 16;
  const tall = o.small ? 4.5 : 6.5;
  const unit = wide / 260;
  const inks = [c.ink, c.ink, c.burnt, c.ink, c.petrol];
  for (let r = Math.floor(from / row); r * row < last - 16; r++) {
    if (r < 1 || noise(r, 10 + o.salt) < 0.1) continue;
    const y = r * row;
    const step = Math.floor(noise(Math.floor(r / 3), 11 + o.salt) * 3 + noise(r, 12) * 1.6);
    const a = left + push(y) + (20 + step * 20) * unit;
    const one = (20 + noise(r, 13 + o.salt) * 70) * unit;
    x.fillStyle = o.salt ? (noise(r, 14) < 0.2 ? c.paper : c.ink) : inks[Math.floor(noise(r, 14) * inks.length)];
    x.fillRect(a, y, one, tall);
    if (noise(r, 15) < 0.68) {
      x.fillStyle = noise(r, 16) < 0.24 && !o.salt ? c.petrol : mix(c.ink, o.paper, 0.38);
      x.fillRect(a + one + 7 * unit, y, Math.min((16 + noise(r, 17 + o.salt) * 78) * unit, left + push(y) + wide - 14 * unit - a - one - 7 * unit), tall);
    }
  }
}
/** The print on the orange strip as it hangs for a cut, from one depth to another. `w` is the width of the sea. */
export function printHeld(x: Ctx, c: Palette, o: { w: number; from: number; to: number; end: number; small: boolean }): void {
  const [left, wide] = HANG[o.small ? 'small' : 'wide'].tests;
  print(x, c, { ...o, left: left * o.w, wide: wide * o.w, paper: c.orange, salt: 1, push: (y) => heldAt(y, o.w, o.small) });
}
/** Where a strip goes to. If it is longer than the sea is deep, it goes on past the bottom of the drawing. */
const endOf = (share: number, floor: number, air: number, deep: number): number => (share >= 1 && floor >= DEEPEST ? deep + 99 : air + share * (deep - FOOT - air));

export const sea: Painting<SeaSlice> = {
  atOnce: true,
  among: 2,
  /** The orange strip, all of it, from whichever slice is asked: its box, and its two edges. */
  mark({ w, h }, _lay, d, { small }) {
    const kind = small ? 'small' : 'wide';
    const [left, wide] = HANG[kind].tests.map((v) => v * w);
    const slot = DECK[kind].y;
    const end = d.tests === null ? slot : Math.max(slot, endOf(d.tests, d.floor, AIR[kind], SLICES * h));
    const n = Math.max(1, Math.ceil((end - slot) / 34));
    const up = d.i * h;
    const edge = (X: number) => Array.from({ length: n + 1 }, (_, i): Pt => {
      const y = lerp(slot, end, i / n);
      return [X + heldAt(y, w, small), y - up];
    });
    return { x: left, y: slot - up, w: wide, h: end - slot, lines: [edge(left), edge(left + wide)] };
  },
  paint(x: Ctx, size: Size, _lay: null, m: Moment, d: SeaSlice): Again {
    const { w, h } = size;
    const c = m.colours;
    const t = m.still ? 0 : m.t;
    const [top, deep] = [d.i * h, SLICES * h];
    const bottom = top + h;
    const air = AIR[m.small ? 'small' : 'wide'];
    /** Where a depth is on the page. The surface is nought. */
    const yOf = (share: number) => air + share * (deep - FOOT - air);
    x.save();
    x.translate(0, -top);
    x.fillStyle = c.pale;
    if (!d.i) x.fillRect(0, 0, w, air + 24);
    // The water, a layer at a time, each with a slow swell along its edge.
    for (let i = 0; i < LAYERS.length; i++) {
      const y = yOf(LAYERS[i].m / Math.max(1, d.floor));
      const next = i + 1 < LAYERS.length ? yOf(LAYERS[i + 1].m / Math.max(1, d.floor)) : Infinity;
      if (y - 30 > bottom || (next + 30 < top && i)) continue;
      if (i && y < air + 40) continue;
      const high = i ? 7 : 10;
      x.fillStyle = mix(c.petrol, c.ink, LAYERS[i].dark);
      const edge = (X: number) => y + Math.sin(X * 0.009 + t * (0.9 - i * 0.12) + i) * high + Math.sin(X * 0.021 - t * 0.6) * high * 0.4;
      x.beginPath();
      x.moveTo(0, bottom);
      for (let k = 0; k <= 48; k++) x.lineTo((k / 48) * w, Math.min(bottom, edge((k / 48) * w)));
      x.lineTo(w, bottom);
      x.fill();
      if (i) continue;
      // The surface itself: a bright line with a paler one trailing under it.
      x.strokeStyle = c.paper;
      for (const [down, thick, alpha] of [[0, 4, 1], [13, 2, 0.35]]) {
        x.globalAlpha = alpha;
        x.lineWidth = thick;
        x.beginPath();
        for (let k = 0; k <= 48; k++) x.lineTo((k / 48) * w, edge((k / 48) * w) + down);
        x.stroke();
      }
      x.globalAlpha = 1;
    }
    if (d.i === 0) light(x, w, h, t, c, air);
    motes(x, w, h, top, d, t, c, m.small, air);
    if (d.floor > 3600) angler(x, w, yOf((m.small ? 3230 : 3050) / d.floor), top, bottom, t, c, m.small);
    const at = HANG[m.small ? 'small' : 'wide'];
    const slot = DECK[m.small ? 'small' : 'wide'].y;
    const reach = m.still ? w * 0.006 : reachOf(w, m.small);
    const down = (share: number) => endOf(share, d.floor, air, deep);
    if (d.i === 0) piles(x, w, air, at.lines[0] + at.lines[1], d.tests === null ? at.lines[0] : at.tests[0], c, m.small);
    const hung = { from: Math.max(slot, top - 14), to: bottom, small: m.small };
    const there = clamp((m.into - LANDED + 0.05) / 0.05);
    if (d.tests !== null && there > 0) {
      // Taken hold of at both ends of its stay: as it lands, and before it widens.
      const held = m.still ? 0 : Math.max(clamp((1 - m.into) / 0.06), smooth(m.out / SETTLED));
      x.globalAlpha = there;
      strip(x, c, { ...hung, left: w * at.tests[0], wide: w * at.tests[1], end: down(d.tests), paper: c.orange, salt: 1, round: 1 - held, push: (y) => lerp(drift(y + 90, t, reach), heldAt(y, w, m.small), held) });
      x.globalAlpha = 1;
    }
    strip(x, c, { ...hung, left: w * at.lines[0], wide: w * at.lines[1], end: down(d.lines), paper: c.cream, salt: 0, round: 1, push: (y) => drift(y, t, reach) });
    if (d.i === 0) {
      const each = [at.lines, ...(d.tests === null ? [] : [at.tests])];
      each.forEach(([left, wide], k) => printer(x, w * left, w * wide, t + k * 0.7, c, m.small));
    }
    x.restore();
    // Nobody can look at the swell through the blades of the spiral, and this is a lot of water to paint.
    return m.into > 0 && m.into < LANDED - 0.08 ? 'rare' : 'calm';
  },
};

const DECK = { wide: { y: 58, thick: 13 }, small: { y: 40, thick: 9 } } as const;
/** How far down the drawing the strips come out. */
export const SLOT = { wide: DECK.wide.y, small: DECK.small.y } as const;
/** A pier, out from the right of the page as far as the strips, on legs that go down into the water. */
function piles(x: Ctx, w: number, air: number, to: number, from: number, c: Palette, small: boolean): void {
  const { y, thick } = DECK[small ? 'small' : 'wide'];
  const out = small ? 8 : 40;
  const left = w * from - out;
  const leg = small ? 6 : 12;
  x.fillStyle = c.rust;
  for (const X of [left + 4, w * to + out * 0.4, ...(small ? [] : [w - 34])]) {
    x.fillRect(X, y, leg, air - y + 8);
    // Under the water they are only a shape.
    x.globalAlpha = 0.45;
    x.fillRect(X, air + 8, leg, small ? 40 : 74);
    x.globalAlpha = 1;
  }
  x.fillStyle = c.ink;
  x.fillRect(left, y, w - left, thick);
}
/** What the strip comes out of, chattering away, with a light on it. */
function printer(x: Ctx, left: number, wide: number, t: number, c: Palette, small: boolean): void {
  const { y, thick } = DECK[small ? 'small' : 'wide'];
  const over = small ? 5 : 13;
  const tall = y - (small ? 7 : 5);
  const jog = t > 0 && t % 2.8 < 1.7 ? Math.sin(t * 34) * 0.9 : 0;
  x.fillStyle = c.ink;
  x.beginPath();
  x.roundRect(left - over + jog, y - tall, wide + over * 2, tall + thick, [small ? 6 : 12, small ? 6 : 12, 2, 2]);
  x.fill();
  x.fillStyle = mix(c.ink, c.cream, 0.22);
  x.fillRect(left + jog, y - tall * 0.42, wide, small ? 3 : 5);
  // The head runs along the slot while it is printing.
  x.fillStyle = c.cream;
  x.fillRect(left + (wide - (small ? 10 : 22)) * (0.5 + 0.5 * Math.sin(t * 5.2)), y - tall * 0.42, small ? 10 : 22, small ? 3 : 5);
  x.fillStyle = t % 0.9 < 0.55 ? c.orange : c.leaf;
  disc(x, left + (small ? 5 : 8) + jog, y - tall * 0.72, small ? 2.4 : 5);
}

/** Shafts of daylight, which don't get far. */
function light(x: Ctx, w: number, h: number, t: number, c: Palette, air: number): void {
  const beam = x.createLinearGradient(0, air, 0, h * 0.94);
  beam.addColorStop(0, fade(c.pale, 1));
  beam.addColorStop(1, fade(c.pale, 0));
  x.fillStyle = beam;
  for (let i = 0; i < 5; i++) {
    const X = w * (0.06 + i * 0.21) + Math.sin(t * 0.23 + i * 2) * 26;
    x.globalAlpha = 0.11 + 0.05 * Math.sin(t * 0.5 + i * 1.7);
    shape(x, [X, air + 14, X + 46 + i * 8, air + 14, X + 130 + i * 20, h * 0.94, X - 30, h * 0.94]);
  }
  x.globalAlpha = 1;
}

/** Something with a light on a stalk, in the part where that is a good idea. */
function angler(x: Ctx, w: number, y0: number, top: number, bottom: number, t: number, c: Palette, small: boolean): void {
  const z = small ? 0.55 : 1.15;
  const X = w * (small ? 0.24 : 0.23) + Math.sin(t * 0.11) * w * (small ? 0.06 : 0.1);
  const y = y0 + Math.sin(t * 0.37) * 14;
  if (y < top - 130 || y > bottom + 130) return;
  const way = Math.cos(t * 0.11) >= 0 ? 1 : -1;
  const glow = 0.72 + 0.28 * Math.sin(t * 1.7) * Math.sin(t * 0.6);
  x.save();
  x.translate(X, y);
  x.scale(z * way, z);
  x.fillStyle = c.orange;
  for (const [r, a] of [[46, 0.1], [27, 0.16]]) {
    x.globalAlpha = a * glow;
    x.beginPath();
    x.arc(78, -30, r, 0, 7);
    x.fill();
  }
  x.globalAlpha = 1;
  x.fillStyle = mix(c.petrol, c.ink, 0.86);
  const tail = Math.sin(t * 2.6) * 7;
  shape(x, [-44, 0, -76, -20 + tail, -68, tail, -76, 20 + tail]);
  shape(x, [-14, -30, 6, -50, 18, -30]);
  x.beginPath();
  x.ellipse(0, 0, 52, 35, 0, 0, Math.PI * 2);
  x.fill();
  // The mouth, and the teeth in it.
  x.fillStyle = mix(c.petrol, c.ink, 0.5);
  shape(x, [54, -2, 12, 7, 46, 21]);
  x.fillStyle = c.cream;
  for (let i = 0; i < 4; i++) shape(x, [20 + i * 8, 5 - i * 1.7, 25 + i * 8, 4 - i * 1.7, 23 + i * 8, 12 - i]);
  x.beginPath();
  x.arc(24, -13, 5.5, 0, 7);
  x.fill();
  x.fillStyle = c.ink;
  x.beginPath();
  x.arc(26, -13, 2.4, 0, 7);
  x.fill();
  x.strokeStyle = mix(c.petrol, c.cream, 0.4);
  x.lineWidth = 2.4;
  x.beginPath();
  x.moveTo(10, -33);
  x.quadraticCurveTo(40, -74, 78, -34);
  x.stroke();
  x.fillStyle = mix(c.orange, c.paper, 0.35 * glow);
  x.beginPath();
  x.arc(78, -30, 6.5, 0, 7);
  x.fill();
  x.restore();
}

/** Bubbles near the top, a slow snow of bits further down, and things that make their own light where there isn't any. */
function motes(x: Ctx, w: number, h: number, top: number, d: SeaSlice, t: number, c: Palette, small: boolean, air: number): void {
  const n = small ? 22 : 46;
  for (let i = 0; i < n; i++) {
    const id = i + d.i * 100;
    const up = d.i === 0 && i % 3 === 0;
    const v = up ? -(16 + noise(id, 2) * 26) : 5 + noise(id, 2) * 11;
    const p = (((noise(id) * h + t * v) % h) + h) % h;
    const y = top + p;
    if (d.i === 0 && p < air + 24) continue;
    const depth = (y / (SLICES * h)) * d.floor;
    const X = noise(id, 3) * w + Math.sin(t * 0.4 + id) * 14;
    // Fades at both ends of its slice, so nothing pops in or out where two slices meet.
    const edge = clamp(Math.min(p, h - p) / 50);
    if (up) {
      x.strokeStyle = c.pale;
      x.lineWidth = 1.5;
      x.globalAlpha = 0.6 * edge;
      x.beginPath();
      x.arc(X, y, 2 + noise(id, 4) * 5, 0, 7);
      x.stroke();
    } else if (depth > 1000 && i % 5 === 0) {
      const glow = Math.max(0, Math.sin(t * (0.5 + noise(id, 5)) + id * 2)) ** 2;
      const r = 2 + noise(id, 6) * 2.4;
      x.fillStyle = i % 2 ? c.orange : c.pale;
      x.globalAlpha = 0.16 * glow * edge;
      x.beginPath();
      x.arc(X, y, r * 5, 0, 7);
      x.fill();
      x.globalAlpha = (0.2 + 0.8 * glow) * edge;
      x.beginPath();
      x.arc(X, y, r, 0, 7);
      x.fill();
    } else {
      x.fillStyle = c.cream;
      x.globalAlpha = lerp(0.18, 0.42, noise(id, 7)) * edge;
      x.beginPath();
      x.arc(X, y, 0.8 + noise(id, 8) * 1.5, 0, 7);
      x.fill();
    }
  }
  x.globalAlpha = 1;
}
