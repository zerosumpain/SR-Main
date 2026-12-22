/**
 * The week's workflow runs as a hanging cloth: a long thread a run, a cross
 * thread for each kind of job, and the runs that went wrong snapped. It hangs
 * from a rail on a wide page; on a phone it is turned on its side so the
 * threads stay thick enough to see. There is always a little breeze.
 */
import type { Again, Ctx, Moment, Painting, Size } from './clock';
import { BUNCH, curtain, pushed, type Curtain } from './cuts/curtain';
import { bump, clamp, easeOut, lerp, noise, spread, tally, whole } from './maths';

export const THREAD_CAP = 600;
export const CROSS_CAP = 36;

export interface ClothData {
  runs: number;
  jobs: number;
  /** How many of the runs did not finish cleanly. */
  bad: number;
}
/** The runs that went wrong, from the share that did not: never nought unless the share is a whole one. */
export const broken = (runs: number, clean: number | null): number => {
  const n = whole(runs);
  if (clean === null || clean >= 1 || !n) return 0;
  return clamp(Math.round(n * (1 - clean)), 1, n);
};

/** How far down thread `i` has come when the weaving is `done`, 0..1. Two dozen are on their way at once, and all of them arrive. */
const AT_ONCE = 24;
export const grownAt = (done: number, threads: number, i: number): number => easeOut((done * (threads + AT_ONCE) - i) / AT_ONCE);

interface ClothLay {
  /** On its side: the rail is on the left and `long` runs across. */
  side: boolean;
  /** Along the rail, and away from it. */
  wide: number;
  long: number;
  from: number;
  pitch: number;
  threads: number;
  snapped: { i: number; at: number }[];
  cross: number;
  /** Where the weaving stops and the fringe begins. */
  body: number;
}
const RAIL = 9;

export function layCloth({ w, h }: Size, d: ClothData, small: boolean): ClothLay {
  const wide = small ? h : w;
  const long = small ? w : h;
  const edge = small ? 10 : clamp(w * 0.03, 20, 64);
  const { per, marks } = tally(d.runs, THREAD_CAP);
  // A quiet week is a ribbon, not three planks.
  const pitch = Math.min((wide - edge * 2) / Math.max(1, marks), 16);
  const snaps = d.bad ? clamp(Math.round(d.bad / per), 1, marks) : 0;
  return {
    side: small, wide, long, pitch, threads: marks, from: edge, body: long * 0.76,
    snapped: spread(marks, snaps, 9).map((i, k) => ({ i, at: 0.2 + noise(k, 8) * 0.56 })),
    cross: marks ? tally(d.jobs, CROSS_CAP).marks : 0,
  };
}

/** Where a point of the cloth is once the breeze and the pointer have had a go at it. */
type Bend = (u: number, v: number) => [number, number];
/** Set while the cloth is a curtain being parted, over the whole view. `x` and `y` are where its box is there. */
interface Parting extends Curtain {
  x: number;
  y: number;
}
function partingOf({ w, h }: Size, m: Moment): Parting | null {
  const s = m.sheet;
  return s && { ...curtain(m.out, { x: -s.x, y: -s.y, w, h }, s, m.small), x: -s.x, y: -s.y };
}

function bender(l: ClothLay, m: Moment, parting: Parting | null): Bend {
  const breeze = breezeIn(l, m, parting ? 1 - clamp(m.out / 0.08) : 1);
  if (!parting) return breeze;
  const { x, y } = parting;
  return (u, v) => {
    const [X, Y] = breeze(u, v);
    if (l.side) {
      const away = parting.rail + X * parting.stretch;
      return [away - x, pushed(parting, Y + y, away) - y];
    }
    const away = parting.rail + Y * parting.stretch;
    return [pushed(parting, X + x, away) - x, away - y];
  };
}
/** `free` is how far it may still blow about: a curtain somebody has hold of hangs straight. */
function breezeIn(l: ClothLay, m: Moment, free: number): Bend {
  const t = m.still ? 1.3 : m.t;
  // Mostly a breath of air, sometimes a proper gust.
  const gust = (m.still ? 1 : 0.75 + 0.55 * Math.sin(t * 0.37) ** 2 + 0.5 * bump((t % 19) - 9, 1.6)) * free;
  const at = m.at && !m.still && free === 1 ? (l.side ? { u: m.at.y, v: m.at.x } : { u: m.at.x, v: m.at.y }) : null;
  return (u, v) => {
    const f = clamp(v / l.long) ** 1.4;
    let a = u + Math.sin(v * 0.007 - t * 0.9 + u * 0.003) * 13 * f * gust;
    const b = v + Math.sin(u * 0.0085 + t * 0.8) * 10 * f * gust;
    if (at) {
      const d = a - at.u;
      a += Math.tanh(d / 14) * bump(d, 52) * 30 * (0.25 + f) * bump(v - at.v, l.long * 0.6);
    }
    return l.side ? [b, a] : [a, b];
  };
}

export const cloth: Painting<ClothData, ClothLay> = {
  lay: (size, d, _was, m) => layCloth(size, d, m.small),
  paint(x: Ctx, { w, h }: Size, l: ClothLay, m: Moment): Again {
    const c = m.colours;
    const done = m.still ? 1 : easeOut(m.age / 2.2);
    const parting = partingOf({ w, h }, m);
    const bend = bender(l, m, parting);
    const shown = Math.min(l.threads, Math.floor(done * (l.threads + AT_ONCE)));
    const span = l.pitch * l.threads;
    const line = (u: number, from: number, to: number, bits = 7) => {
      for (let i = 0; i <= bits; i++) {
        const p = bend(u, lerp(from, to, i / bits));
        if (i) x.lineTo(p[0], p[1]);
        else x.moveTo(p[0], p[1]);
      }
    };
    // Filled, and one at a time. Stroked in one path, as a pen would, they take a computer without a graphics card four times as long.
    const half = Math.max(0.6, l.pitch * 0.74) / 2;
    const [dx, dy] = l.side ? [0, half] : [half, 0];
    const back = new Float64Array(16);
    const thread = (u: number, from: number, to: number, bits: number) => {
      x.beginPath();
      for (let i = 0; i <= bits; i++) {
        const [X, Y] = bend(u, lerp(from, to, i / bits));
        x.lineTo(X - dx, Y - dy);
        back[i * 2] = X + dx;
        back[i * 2 + 1] = Y + dy;
      }
      for (let i = bits; i >= 0; i--) x.lineTo(back[i * 2], back[i * 2 + 1]);
      x.fill();
    };
    /** One that hangs quite straight. A plain box is far the quickest thing to fill. */
    const plumb = (u: number, from: number, to: number) => {
      const [[a, b], [e, f]] = [bend(u, from), bend(u, to)];
      x.fillRect(Math.min(a, e) - dx, Math.min(b, f) - dy, Math.abs(e - a) + dx * 2, Math.abs(f - b) + dy * 2);
    };
    const across = (i: number) => l.from + (i + 0.5) * l.pitch;
    const cut = new Set(l.snapped.map((s) => s.i));
    x.lineCap = 'butt';
    x.fillStyle = c.mark2;
    const tight = parting && m.out > 0.08 ? bunched(parting, l) : null;
    if (parting && tight) solid(x, l, c.mark2, parting, bend, shown);
    for (const tone of [0, 1]) {
      x.globalAlpha = tone ? 1 : 0.8;
      for (let i = tone; i < shown; i += 2) {
        if (cut.has(i)) continue;
        const u = across(i);
        const how = tight?.(u);
        const end = lengthOf(l, i) * grownAt(done, l.threads, i);
        if (how === 'solid') thread(u, l.body * 0.97, end, 2);
        else if (how === 'free') plumb(u, 0, end);
        else thread(u, 0, end, 7);
      }
    }
    x.globalAlpha = 1;
    if (parting) folds(x, l, c.deep, shown, m.out, (i) => tight?.(across(i)) !== 'free' && line(across(i), 0, lengthOf(l, i)));
    // Over one, under one: a dash a thread, starting one along on every other row.
    const row = l.body / Math.max(1, l.cross);
    x.strokeStyle = c.text;
    x.lineWidth = clamp(row * 0.36, 1.2, 14);
    const reach = l.pitch * shown;
    const weft = (j: number, from: number, to: number, scale: number) => {
      const bits = Math.max(2, Math.round(((to - from) / Math.max(1, l.wide)) * 44));
      x.setLineDash([l.pitch * 1.44 * scale, l.pitch * 0.56 * scale]);
      x.lineDashOffset = ((j % 2) * l.pitch + l.pitch * 0.22 + from - l.from) * scale;
      x.beginPath();
      for (let k = 0; k <= bits; k++) {
        const p = bend(lerp(from, to, k / bits), (j + 0.6) * row);
        if (k) x.lineTo(p[0], p[1]);
        else x.moveTo(p[0], p[1]);
      }
      x.stroke();
    };
    for (let j = 0; j < l.cross && shown; j++) {
      const [from, to] = [l.from, l.from + reach];
      const half = parting?.half(parting.rail + (j + 0.6) * row * parting.stretch) ?? 0;
      if (!parting || !half) {
        weft(j, from, to, 1);
        continue;
      }
      // It gives where the curtain parts, and bunches up with the threads it is woven through.
      const seam = parting.seam - (l.side ? parting.y : parting.x);
      const loose = half / (1 - BUNCH);
      for (const [a, b, scale] of [[from, seam - loose, 1], [seam - loose, seam - 1, BUNCH], [seam + 1, seam + loose, BUNCH], [seam + loose, to, 1]])
        if (Math.min(b, to) > Math.max(a, from)) weft(j, Math.max(a, from), Math.min(b, to), scale);
    }
    x.setLineDash([]);
    // The ones that went: a loose end curling up where it gave, and the rest still hanging on below.
    x.strokeStyle = c.mark;
    x.lineCap = 'round';
    x.lineWidth = clamp(l.pitch * 1.25, 3.5, 9);
    const t = m.still ? 1.3 : m.t;
    for (const { i, at } of l.snapped) {
      if (i >= shown) continue;
      const u = across(i);
      const v = at * l.body;
      const swing = Math.sin(t * 1.3 + i) * 6;
      const [X, Y] = bend(u, v);
      x.beginPath();
      line(u, 0, v);
      if (l.side) x.bezierCurveTo(X + 18, Y, X + 26, Y + 14 + swing, X + 12, Y + 20 + swing);
      else x.bezierCurveTo(X, Y + 20, X + 22 + swing, Y + 36, X + 28 + swing, Y + 16);
      x.stroke();
      x.beginPath();
      line(u, Math.min(l.body * 0.96, v + l.body * 0.2), l.body + (l.long - l.body) * 0.9);
      x.stroke();
    }
    x.fillStyle = c.text;
    const rail = parting ? parting.rail - (l.side ? parting.x : parting.y) : 0;
    if (l.side) x.fillRect(rail, 0, RAIL, h * done);
    else x.fillRect(0, rail, w * done, RAIL);
    if (!l.threads) pegs(x, l, c.line, rail + RAIL, l.side ? h : w, 26 * (1 - clamp((m.out - 0.12) / 0.2, 0, 1)));
    return l.threads > 0 || m.age < 2.4;
  },
};

/** Woven as far as the body goes, and then a bit of fringe. */
const lengthOf = (l: ClothLay, i: number): number => l.body + (l.long - l.body) * (0.4 + noise(i) * 0.45);

/** The least and the most the curtain is open anywhere down the cloth. */
function openings(c: Parting, l: ClothLay): [number, number] {
  const at = Array.from({ length: 9 }, (_, i) => c.half(c.rail + (i / 8) * l.long * c.stretch));
  return [Math.min(...at), Math.max(...at)];
}
/** Which threads are in the bunch all the way down, and which have not been touched yet: both are quicker to draw than the ones that bend. */
function bunched(c: Parting, l: ClothLay): (u: number) => 'solid' | 'free' | null {
  const [least, most] = openings(c, l);
  const seam = c.seam - (l.side ? c.y : c.x);
  return (u) => {
    const d = Math.abs(u - seam) * (1 - BUNCH);
    return d < least ? 'solid' : d > most ? 'free' : null;
  };
}
/** From where to where along the rail there is cloth on either side of the seam, `deep` into it. Only where there are threads: a week with one run in it is no curtain. */
export function piecesOf(l: Pick<ClothLay, 'from' | 'pitch'>, seam: number, deep: number, threads: number): [number, number][] {
  const last = l.from + l.pitch * threads;
  const pieces: [number, number][] = [[Math.max(l.from, seam - deep), Math.min(last, seam - l.pitch * 0.2)], [Math.max(l.from, seam + l.pitch * 0.2), Math.min(last, seam + deep)]];
  return pieces.filter(([a, b]) => b > a);
}
/** Pushed together they touch, so they are painted as one piece on each side, down to the fringe. */
function solid(x: Ctx, l: ClothLay, colour: string, c: Parting, bend: Bend, shown: number): void {
  const deep = openings(c, l)[0] / (1 - BUNCH);
  if (deep <= 0) return;
  x.fillStyle = colour;
  for (const [a, b] of piecesOf(l, c.seam - (l.side ? c.y : c.x), deep, shown)) {
    x.beginPath();
    for (let i = 0; i <= 10; i++) x.lineTo(...bend(a, (l.body * i) / 10));
    for (let i = 10; i >= 0; i--) x.lineTo(...bend(b, (l.body * i) / 10));
    x.fill();
  }
}
/** Bunched up, threads this close are one flat colour. A darker one here and there keeps them threads. */
function folds(x: Ctx, l: ClothLay, colour: string, shown: number, out: number, one: (i: number) => unknown): void {
  x.strokeStyle = colour;
  x.lineWidth = Math.max(1, l.pitch * 0.34);
  x.globalAlpha = clamp((out - 0.05) / 0.12);
  for (let i = 2; i < shown; i += 4) {
    x.beginPath();
    one(i);
    x.stroke();
  }
  x.globalAlpha = 1;
}

/** Nothing ran: an empty rail with the pegs still on it. They go up into it as it leaves, or they would hang on in the window after it. */
function pegs(x: Ctx, l: ClothLay, colour: string, under: number, long: number, deep: number): void {
  x.fillStyle = colour;
  const n = Math.floor(long / 46);
  for (let i = 0; i < Math.min(60, n); i++) {
    const at = (i + 0.5) * 46;
    if (l.side) x.fillRect(under, at - 4, deep, 8);
    else x.fillRect(at - 4, under, 8, deep);
  }
}
