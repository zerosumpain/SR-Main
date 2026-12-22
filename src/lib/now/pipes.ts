/**
 * Who does the thinking: one bundle of pipes, a lane for each model as wide as
 * its share of the week's calls, each running down to a paddle wheel. A dot is
 * a call and pushes its wheel on by one paddle. There may be one model or five.
 */
import type { Again, Ctx, Moment, Painting, Size } from './clock';
import { far, swollen } from './cuts/fatter';
import { clamp, easeOut, overshoot, tally } from './maths';
import type { Palette } from './palette';

export interface PipesData {
  /** Each model's share of the calls, 0..1, largest first. */
  shares: number[];
  /** Calls in the week. */
  calls: number;
  /** Which lane the next poster comes out of (`laneFor`). */
  lane?: number;
}
/** The space the labels take under the wheels, and the drawing's above them. The poster is laid out to match. */
export const LABELS = 124;
export const STAGE = 346;
/** A day goes by in a minute, so a dot has to stand for more than one call once there are more than this a day. */
const BUSIEST = 540;
export const PADDLES = 10;
export const dotWorth = (calls: number): number => tally(calls / 7, BUSIEST).per;

/** On a phone the wheels go down the page, and a row is as high as its wheel needs. In hundredths of the width. */
export const PHONE = { wheel: 20, bundle: 13, gap: 56 } as const;
export const wheelSize = (share: number, most: number): number => Math.sqrt(clamp(share) / Math.max(0.0001, most));
export const PIPE_PAINTS = ['orange', 'cream', 'pale', 'leaf', 'ink'] as const;

/** The pipe that is the colour of the poster after this one: cream at night, black by day. With none of that colour, the widest. */
export const laneFor = (lanes: number, dark: boolean): number => {
  const i = PIPE_PAINTS.indexOf(dark ? 'cream' : 'ink');
  return i < lanes ? i : 0;
};

type Pt = readonly [number, number];
export interface Track {
  pts: Pt[];
  /** How far along each point is. */
  far: number[];
  long: number;
}
/** A line through `corners`, each bend rounded by its own radius. Bends are right angles. */
export function track(corners: readonly Pt[], radii: readonly number[]): Track {
  const pts: Pt[] = [corners[0]];
  for (let i = 1; i < corners.length - 1; i++) {
    const [a, b, c] = [corners[i - 1], corners[i], corners[i + 1]];
    const la = Math.hypot(a[0] - b[0], a[1] - b[1]) || 1;
    const lc = Math.hypot(c[0] - b[0], c[1] - b[1]) || 1;
    const q = Math.min(radii[i - 1] ?? 0, la, lc);
    const u = [(a[0] - b[0]) / la, (a[1] - b[1]) / la];
    const v = [(c[0] - b[0]) / lc, (c[1] - b[1]) / lc];
    for (let k = 0; k <= 14; k++) {
      const t = (k / 14) * (Math.PI / 2);
      const s = q * (1 - Math.sin(t));
      const e = q * (1 - Math.cos(t));
      pts.push([b[0] + u[0] * s + v[0] * e, b[1] + u[1] * s + v[1] * e]);
    }
  }
  pts.push(corners[corners.length - 1]);
  const far = [0];
  for (let i = 1; i < pts.length; i++) far.push(far[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
  return { pts, far, long: far[far.length - 1] };
}
export function along(t: Track, s: number): { x: number; y: number } {
  let lo = 0;
  let hi = t.pts.length - 1;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (t.far[mid] <= s) lo = mid;
    else hi = mid;
  }
  const q = clamp((s - t.far[lo]) / Math.max(1e-6, t.far[hi] - t.far[lo]));
  return { x: t.pts[lo][0] + (t.pts[hi][0] - t.pts[lo][0]) * q, y: t.pts[lo][1] + (t.pts[hi][1] - t.pts[lo][1]) * q };
}

export interface Branch {
  track: Track;
  /** The lane's width. */
  fat: number;
  /** Its middle line before the bends are rounded, and how round each one is. */
  corners: Pt[];
  bends: [number, number];
  wheel: { x: number; y: number; r: number };
  share: number;
}
/** Where on the wheel a dot lands, up and to the right of the middle. */
const LANDS = Math.atan2(-0.9, 0.42);

export function layPipes({ w, h }: Size, d: PipesData, small: boolean): Branch[] {
  const n = Math.min(d.shares.length, PIPE_PAINTS.length);
  if (!n) return [];
  const shares = d.shares.slice(0, n);
  const most = Math.max(...shares);
  const pad = clamp(w * 0.03, 20, 64);
  const bundle = small ? (w * PHONE.bundle) / 100 : n === 1 ? 84 : clamp(w * 0.1, 90, 170);
  const lanes = shares.map((s) => Math.max(small ? 4 : 6, s * bundle));
  const all = lanes.reduce((a, b) => a + b, 0);
  const right = w - (small ? 12 : pad);
  const left = right - all;
  let before = 0;
  let down = 0;
  const lay = (corners: Pt[], round: [number, number]) => {
    // A bend is never rounder than there is pipe for.
    const long = (i: number) => Math.hypot(corners[i + 1][0] - corners[i][0], corners[i + 1][1] - corners[i][1]);
    const bends: [number, number] = [Math.min(round[0], long(0), long(1)), Math.min(round[1], long(1), long(2))];
    return { corners, bends, track: track(corners, bends) };
  };
  return shares.map((share, i) => {
    const fat = lanes[i];
    const o = before + fat / 2;
    before += fat;
    if (small) {
      const r = (w * PHONE.wheel * wheelSize(share, most)) / 100;
      const run = down + 12 + fat / 2;
      const wheel = { x: 20 + (w * PHONE.wheel) / 100, y: down + 12 + fat + 22 + r, r };
      down += (w * (PHONE.wheel * 2 * wheelSize(share, most) + PHONE.bundle * share)) / 100 + PHONE.gap;
      const x = wheel.x + r * 0.42;
      return { fat, share, wheel, ...lay([[left + o, -60], [left + o, run], [x, run], [x, wheel.y - r * 0.9]], [Math.min(run + 60, 12 + o), 8 + fat / 2]) };
    }
    const col = (left - pad - 40) / Math.max(n, 2);
    const r = Math.min(col * 0.485, 126) * wheelSize(share, most);
    const wheel = { x: pad + i * col + r + 4, y: h - LABELS - r - 8, r };
    const run = h - LABELS - STAGE + 24 + o;
    const x = wheel.x + r * 0.42;
    return { fat, share, wheel, ...lay([[left + o, -120], [left + o, run], [x, run], [x, wheel.y - r * 0.9]], [34 + o, 22 + fat / 2]) };
  });
}

/** The lane that turns into the next poster. */
const chosen = (branches: Branch[], d: PipesData): Branch | undefined => branches[clamp(d.lane ?? 0, 0, branches.length - 1)];

export const pipework: Painting<PipesData, Branch[]> = {
  cuts: true,
  lay: (size, d, _was, m) => layPipes(size, d, m.small),
  mark: ({ w, h }, branches, d) => {
    const b = chosen(branches, d);
    if (!b) return { x: 0, y: 0, w, h };
    const [[x], [, y], ...rest] = b.corners;
    // From where it comes into the drawing: on a phone that is not the top of the window.
    return { x: x - b.fat / 2, y: 0, w: b.fat, h: y, lines: [[[x, 0], [x, y], ...rest]], spots: b.bends.map((r) => ({ x: 0, y: 0, w: r * 2, h: r * 2 })) };
  },
  paint(x: Ctx, size: Size, branches: Branch[], m: Moment, d: PipesData): Again {
    const c = m.colours;
    // As the one gets fatter the lanes outside its bend are shoved out, down and to the right, and those inside it up and to the left.
    // On a phone there is no room to go sideways: they would be gone before anybody saw them go.
    const pipe = chosen(branches, d);
    const shoved = pipe && m.out > 0 ? Math.max(0, swollen(m.out, far(pipe.corners, pipe.bends, size)) - pipe.fat / 2) : 0;
    const aside = (i: number): [number, number] => {
      const by = Math.sign(i - branches.indexOf(pipe!)) * shoved;
      return [m.small && by > 0 ? 0 : by, by];
    };
    const speed = m.small ? 62 : 120;
    // Dots a minute, for a day squeezed into a minute.
    const pace = d.calls / 7 / dotWorth(d.calls);
    x.lineJoin = 'round';
    x.lineCap = 'butt';
    branches.forEach((b, i) => {
      if (b === pipe && shoved > b.wheel.r * 2) return;
      x.save();
      x.translate(...aside(i));
      wheelAt(x, b, c, i, m, pace * b.share, speed);
      x.restore();
    });
    for (let i = branches.length - 1; i >= 0; i--) {
      const b = branches[i];
      // By now the next poster is lying over it.
      if (b === pipe && shoved) continue;
      const grown = m.still ? 1 : easeOut((m.age - i * 0.12) / 1.3);
      if (grown <= 0) continue;
      x.save();
      x.translate(...aside(i));
      x.beginPath();
      // There is always more pipe above the window.
      if (shoved) x.moveTo(b.corners[0][0], b.corners[0][1] - shoved);
      b.track.pts.forEach(([X, Y], k) => (k || shoved ? x.lineTo(X, Y) : x.moveTo(X, Y)));
      x.strokeStyle = c[PIPE_PAINTS[i]];
      x.lineWidth = Math.max(2, b.fat - (m.small ? 1.5 : 3));
      if (grown < 1) x.setLineDash([b.track.long * grown, b.track.long * 2]);
      x.stroke();
      x.setLineDash([]);
      dots(x, b, i, c, m, pace * b.share, speed, b.track.long * grown);
      x.restore();
    }
    return true;
  },
};
/** How many dots have set off down a pipe. The first ones left long ago, so it is never empty. */
const sent = (m: Moment, i: number, pace: number): number => (m.t / 60) * pace + i * 0.37;

function dots(x: Ctx, b: Branch, i: number, c: Palette, m: Moment, pace: number, speed: number, to: number): void {
  if (pace <= 0) return;
  const step = (speed * 60) / pace;
  const gone = sent(m, i, pace);
  const r = clamp(b.fat * 0.22, m.small ? 1.6 : 2.2, 6);
  const wide = Math.max(0, b.fat / 2 - r - 3);
  x.fillStyle = PIPE_PAINTS[i] === 'ink' ? c.cream : c.ink;
  x.beginPath();
  const first = Math.floor(gone);
  // As many as fit on the pipe, however busy the week was.
  for (let k = 0; k <= Math.min(600, Math.ceil(b.track.long / step)); k++) {
    const s = (gone - first + k) * step;
    if (s > to) break;
    const p = along(b.track, s);
    const q = along(b.track, s + 2);
    const len = Math.hypot(q.x - p.x, q.y - p.y) || 1;
    const side = Math.sin((first - k) * 2.4) * wide;
    const X = p.x - ((q.y - p.y) / len) * side;
    const Y = p.y + ((q.x - p.x) / len) * side;
    x.moveTo(X + r, Y);
    x.arc(X, Y, r, 0, 7);
  }
  x.fill();
}

function wheelAt(x: Ctx, b: Branch, c: Palette, i: number, m: Moment, pace: number, speed: number): void {
  const { x: X, y: Y, r } = b.wheel;
  const paint = c[PIPE_PAINTS[i]];
  const up = m.still ? 1 : overshoot((m.age - 0.25 - i * 0.1) / 0.8);
  if (up <= 0) return;
  // In step with the dots: each one that gets here finds the next paddle waiting for it.
  const step = pace > 0 ? (speed * 60) / pace : 0;
  const landed = pace > 0 ? sent(m, i, pace) - b.track.long / step : 0;
  const turn = (landed / PADDLES) * Math.PI * 2;
  const dark = PIPE_PAINTS[i] === 'ink';
  x.save();
  x.translate(X, Y);
  x.scale(up, up);
  x.fillStyle = c.deep;
  x.beginPath();
  x.arc(0, 0, r, 0, 7);
  x.fill();
  x.save();
  x.rotate(LANDS + turn);
  x.fillStyle = paint;
  x.beginPath();
  for (let k = 0; k < PADDLES; k++) {
    const a = (k / PADDLES) * Math.PI * 2;
    const [co, si] = [Math.cos(a), Math.sin(a)];
    const at = (u: number, v: number): [number, number] => [(co * u - si * v) * r, (si * u + co * v) * r];
    x.moveTo(...at(0.2, -0.018));
    x.lineTo(...at(0.62, -0.024));
    x.lineTo(...at(0.97, -0.15));
    x.lineTo(...at(0.94, 0.07));
    x.lineTo(...at(0.62, 0.03));
    x.lineTo(...at(0.2, 0.018));
    x.closePath();
  }
  x.fill();
  x.restore();
  x.strokeStyle = paint;
  x.lineWidth = Math.max(2, r * 0.035);
  x.beginPath();
  x.arc(0, 0, r * 0.62, 0, 7);
  x.stroke();
  x.fillStyle = paint;
  x.beginPath();
  x.arc(0, 0, r * 0.2, 0, 7);
  x.fill();
  x.fillStyle = dark ? c.cream : c.ink;
  x.beginPath();
  x.arc(0, 0, r * 0.06, 0, 7);
  x.fill();
  if (pace > 0) {
    // The last few to land ride round, then drop off the bottom.
    const size = clamp(b.fat * 0.22, m.small ? 1.6 : 2.2, 6);
    const perSecond = pace / 60;
    const first = Math.floor(landed);
    x.fillStyle = c.cream;
    for (let k = 0; k < 40; k++) {
      const since = landed - first + k;
      const a = (since / PADDLES) * Math.PI * 2;
      if (a < 2) {
        x.beginPath();
        x.arc(Math.cos(LANDS + a) * r * 0.82, Math.sin(LANDS + a) * r * 0.82, size, 0, 7);
        x.fill();
        continue;
      }
      const fall = (since - (2 / (Math.PI * 2)) * PADDLES) / perSecond;
      if (fall > 0.55) break;
      x.globalAlpha = 1 - fall / 0.55;
      x.beginPath();
      x.arc(Math.cos(LANDS + 2) * r * 0.82 - fall * 20, Math.sin(LANDS + 2) * r * 0.82 + fall * fall * 320, size, 0, 7);
      x.fill();
      x.globalAlpha = 1;
    }
  }
  x.restore();
}

/** The word count usually quoted for War and Peace in English, and the usual rule of three words to four tokens. Both rough, and the page says so. */
const WAR_AND_PEACE = 587_000;
export const SHELF_CAP = 24;
export const warAndPeace = (tokens: number): number => (tokens * 0.75) / WAR_AND_PEACE;
