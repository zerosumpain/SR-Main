/**
 * The week's workflow runs as a hanging cloth: a long thread a run, a cross
 * thread for each kind of job, and the runs that went wrong snapped. It hangs
 * from a rail on a wide page; on a phone it is turned on its side so the
 * threads stay thick enough to see. There is always a little breeze.
 */
import type { Again, Ctx, Moment, Painting, Size } from './clock';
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

function bender(l: ClothLay, m: Moment): Bend {
  const t = m.still ? 1.3 : m.t;
  // Mostly a breath of air, sometimes a proper gust.
  const gust = m.still ? 1 : 0.75 + 0.55 * Math.sin(t * 0.37) ** 2 + 0.5 * bump((t % 19) - 9, 1.6);
  const at = m.at && !m.still ? (l.side ? { u: m.at.y, v: m.at.x } : { u: m.at.x, v: m.at.y }) : null;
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
    const bend = bender(l, m);
    const shown = Math.min(l.threads, Math.floor(done * (l.threads + AT_ONCE)));
    const span = l.pitch * l.threads;
    const line = (u: number, from: number, to: number, bits = 7) => {
      for (let i = 0; i <= bits; i++) {
        const p = bend(u, lerp(from, to, i / bits));
        if (i) x.lineTo(p[0], p[1]);
        else x.moveTo(p[0], p[1]);
      }
    };
    const across = (i: number) => l.from + (i + 0.5) * l.pitch;
    const cut = new Set(l.snapped.map((s) => s.i));
    x.lineCap = 'butt';
    x.strokeStyle = c.mark2;
    x.lineWidth = Math.max(0.6, l.pitch * 0.74);
    for (const tone of [0, 1]) {
      x.globalAlpha = tone ? 1 : 0.8;
      x.beginPath();
      for (let i = tone; i < shown; i += 2) {
        if (cut.has(i)) continue;
        line(across(i), 0, (l.body + (l.long - l.body) * (0.4 + noise(i) * 0.45)) * grownAt(done, l.threads, i));
      }
      x.stroke();
    }
    x.globalAlpha = 1;
    // Over one, under one: a dash a thread, starting one along on every other row.
    const row = l.body / Math.max(1, l.cross);
    x.strokeStyle = c.text;
    x.lineWidth = clamp(row * 0.36, 1.2, 14);
    const reach = l.pitch * shown;
    const bits = Math.max(2, Math.round((reach / Math.max(1, l.wide)) * 44));
    for (let j = 0; j < l.cross && shown; j++) {
      x.setLineDash([l.pitch * 1.44, l.pitch * 0.56]);
      x.lineDashOffset = (j % 2) * l.pitch + l.pitch * 0.22;
      x.beginPath();
      for (let k = 0; k <= bits; k++) {
        const p = bend(l.from + (reach * k) / bits, (j + 0.6) * row);
        if (k) x.lineTo(p[0], p[1]);
        else x.moveTo(p[0], p[1]);
      }
      x.stroke();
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
    if (l.side) x.fillRect(0, 0, RAIL, h * done);
    else x.fillRect(0, 0, w * done, RAIL);
    if (!l.threads) pegs(x, l, c.line, w, h);
    return l.threads > 0 || m.age < 2.4;
  },
};

/** Nothing ran: an empty rail with the pegs still on it. */
function pegs(x: Ctx, l: ClothLay, colour: string, w: number, h: number): void {
  x.fillStyle = colour;
  const n = Math.floor((l.side ? h : w) / 46);
  for (let i = 0; i < Math.min(60, n); i++) {
    const at = (i + 0.5) * 46;
    if (l.side) x.fillRect(RAIL, at - 4, 26, 8);
    else x.fillRect(at - 4, RAIL, 8, 26);
  }
}
