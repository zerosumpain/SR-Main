/**
 * Every page view of 28 days as a dot, a column a day. Two drawings on top of
 * each other: the dots, which cost nothing once they have landed, and a small
 * figure that hops along the tops of the columns, a second a day, telling the
 * page which day it is standing on.
 */
import type { Again, Ctx, Moment, Painting, Size } from './clock';
import { OVER, risen, turns } from './cuts/days';
import { clamp, easeOut, lerp, noise, tally, whole } from './maths';

/** Past this many dots a poster is a grey smear, so a dot starts to stand for several views. */
export const DOT_CAP = 6500;

export interface DaysLay {
  /** What one dot stands for. */
  per: number;
  /** Dots in each column, and how many there were before the last change. */
  dots: number[];
  had: number[];
  /** A column's width, how many dots go across it, and from one dot to the next. */
  cw: number;
  across: number;
  pitch: number;
  r: number;
  base: number;
  /** Seconds until the last dot has landed. */
  settled: number;
}
/** Kept free above the tallest column, for the walker and its label. */
const HEAD = 92;

export function layDays({ w, h }: Size, counts: readonly number[], was: DaysLay | null = null): DaysLay {
  const { per } = tally(counts.reduce((n, c) => n + whole(c), 0), DOT_CAP);
  const dots = counts.map((c) => Math.ceil(whole(c) / per));
  const most = Math.max(1, ...dots);
  const cw = w / Math.max(1, counts.length);
  const room = Math.max(20, h - HEAD);
  // The biggest dots that fit, so the best day always stands as high as there is room for.
  const pitchAt = (n: number) => Math.min(18, (cw * 0.88) / n, room / Math.ceil(most / n));
  let across = 1;
  for (let n = 2; n <= 40; n++) if (pitchAt(n) > pitchAt(across)) across = n;
  const pitch = pitchAt(across);
  const rows = Math.ceil(most / across);
  return { per, dots, had: was && was.per === per && was.dots.length === dots.length ? was.dots : dots, cw, across, pitch, r: pitch * 0.42, base: h - 6, settled: fallAt(counts.length - 1, rows) + FALL };
}
const FALL = 0.55;
const fallAt = (col: number, row: number): number => col * 0.035 + Math.min(1.1, row * 0.012);

/** The middle of a column, and the y its top dot reaches. */
export const topOf = (l: DaysLay, i: number): { x: number; y: number } => ({
  x: (i + 0.5) * l.cw,
  y: l.base - Math.max(0.6, Math.ceil((l.dots[i] ?? 0) / l.across)) * l.pitch,
});
/** Which column a point is over, or null off the ends. */
export function columnAt(x: number, w: number, columns: number): number | null {
  const i = Math.floor((x / Math.max(1, w)) * columns);
  return columns && i >= 0 && i < columns ? i : null;
}

/** A whole column at rest: a dotted line for each file of dots, which is far cheaper than an arc for each. */
function column(x: Ctx, l: DaysLay, i: number, dots: number): void {
  const left = i * l.cw + (l.cw - l.across * l.pitch) / 2;
  x.lineCap = 'round';
  x.lineWidth = l.r * 2;
  x.setLineDash([0.01, l.pitch - 0.01]);
  x.beginPath();
  for (let j = 0; j < Math.min(l.across, dots); j++) {
    const high = Math.floor((dots - 1 - j) / l.across);
    const X = left + (j + 0.5) * l.pitch;
    x.moveTo(X, l.base - l.pitch * 0.5);
    x.lineTo(X, l.base - (high + 0.5) * l.pitch - 0.02);
  }
  x.stroke();
  x.setLineDash([]);
}

/** The columns as boxes, a line high at least: where the cut into the next poster starts from ($lib/now/cuts/days). */
export const columnsOf = (l: DaysLay): { x: number; y: number; w: number; h: number }[] =>
  l.dots.map((n, i) => {
    const [w, h] = [l.across * l.pitch, Math.max(2, Math.ceil(n / l.across) * l.pitch)];
    return { x: (i + 0.5) * l.cw - w / 2, y: l.base - h, w, h };
  });

export const dayDots: Painting<number[], DaysLay> = {
  lay: (size, counts, was) => layDays(size, counts, was),
  mark: ({ w, h }, l) => ({ x: 0, y: 0, w, h, spots: columnsOf(l) }),
  paint(x: Ctx, { h }: Size, l: DaysLay, m: Moment): Again {
    const c = m.colours;
    const last = l.dots.length - 1;
    const falling = !m.still && m.age < l.settled;
    const adding = !m.still && m.changed < 1.6;
    // A day nobody came is still a day: a short mark on the ground.
    // It comes with the first dots: until then this is still the front of somebody's coat.
    x.fillStyle = c.line;
    if (m.still || m.age > 0) l.dots.forEach((_, i) => x.fillRect((i + 0.06) * l.cw, l.base + 2, l.cw * 0.88, 2));
    l.dots.forEach((n, i) => {
      x.fillStyle = x.strokeStyle = i === last ? c.mark : c.text;
      if (!falling) {
        const from = adding ? Math.min(n, l.had[i]) : n;
        if (from) column(x, l, i, from);
        if (from < n) drop(x, l, i, from, n, (j) => clamp((m.changed - Math.min(0.6, (j - from) * 0.05)) / 0.8), h);
      } else drop(x, l, i, 0, n, (_, row) => clamp((m.age - fallAt(i, row)) / FALL), h);
    });
    return falling || adding;
  },
};
/** Dots `from` to `to` of a column, each on its own way down. */
function drop(x: Ctx, l: DaysLay, i: number, from: number, to: number, how: (j: number, row: number) => number, h: number): void {
  const left = i * l.cw + (l.cw - l.across * l.pitch) / 2;
  x.beginPath();
  for (let j = from; j < to; j++) {
    const row = Math.floor(j / l.across);
    const q = how(j, row);
    if (q <= 0) break;
    const X = left + ((j % l.across) + 0.5) * l.pitch;
    const Y = l.base - (row + 0.5) * l.pitch - (1 - q * q) * h * 0.95;
    if (l.r < 1.8) x.rect(X - l.r, Y - l.r, l.r * 2, l.r * 2);
    else {
      x.moveTo(X + l.r, Y);
      x.arc(X, Y, l.r, 0, 7);
    }
  }
  x.fill();
}

export interface WalkData {
  counts: number[];
  /** The day someone has pointed at, tapped or reached with the arrow keys. */
  pick: number | null;
}
export interface Spot {
  day: number;
  /** Where its label may hang. */
  x: number;
  y: number;
  /** The walker is out, rather than standing on the best day with nothing to add. */
  out: boolean;
}
export const bestDay = (counts: readonly number[]): number => counts.indexOf(Math.max(...counts, 0));

/** A box on the plot: left, top, right, bottom. */
type Box = readonly [number, number, number, number];
export const touching = (a: Box, b: Box): boolean => a[0] < b[2] && b[0] < a[2] && a[1] < b[3] && b[1] < a[3];

/** Where the walk has got to `s` seconds in: a second a day, then a rest at the end. */
export function walkAt(s: number, days: number): { day: number; hop: number } {
  const at = s % (days + 3);
  const day = Math.min(days - 1, Math.floor(at));
  return { day, hop: at < days - 1 ? clamp((at - day - 0.5) / 0.5) : 0 };
}

/** Each page gets its own walker, because it remembers where it was standing. */
export function walker(tell: (spot: Spot) => void): Painting<WalkData, DaysLay> {
  let began: number | null = null;
  let picked: number | null = null;
  let last: { x: number; y: number } | null = null;
  let lit = 0;
  /** The day it was on when the cut began, and where it stood. */
  let lifted: { day: number; x: number; y: number } | null = null;
  return {
    lay: (size, d, was) => layDays(size, d.counts, was),
    // Its spot is the column it is standing on, which carries it off.
    mark: ({ w, h }, l) => ({ x: 0, y: 0, w, h, spots: columnsOf(l).slice(lit, lit + 1) }),
    paint(x: Ctx, _size: Size, l: DaysLay, m: Moment, d: WalkData): Again {
      const days = d.counts.length;
      const best = bestDay(d.counts);
      if (!days || best < 0 || !d.counts[best]) return false;
      if (!m.still && m.age < l.settled + 0.2) return true;
      if (m.sheet && last) {
        lifted ??= { day: Math.min(days - 1, lit), ...last };
        // It carries on from there if the reader comes back.
        began = m.t - lifted.day;
        ride(x, l, m, lifted);
        return true;
      }
      // Carried out of the window. It is back when the cut lifts it again.
      if (lifted && m.out > 0) return false;
      lifted = null;
      if (d.pick !== null) picked = d.pick;
      else if (picked !== null) {
        // Carry on from the day they left it on.
        began = m.t - picked - 0.1;
        picked = null;
      }
      began ??= m.t;
      const auto = walkAt(Math.max(0, m.t - began), days);
      const standing = d.pick ?? (m.still ? best : null);
      const day = Math.min(days - 1, standing ?? auto.day);
      const hop = standing === null ? auto.hop : 0;
      const a = topOf(l, day);
      const b = topOf(l, Math.min(days - 1, day + 1));
      const to = { x: lerp(a.x, b.x, hop), y: lerp(a.y, b.y, hop) - Math.sin(hop * Math.PI) * (16 + Math.abs(a.y - b.y) * 0.35) };
      const start = standing === null && m.t - began < 0.5 && day === 0 ? 1 - easeOut((m.t - began) / 0.5) : 0;
      // Picking a day far away slides it there instead of blinking.
      const far = last && !m.still && Math.hypot(to.x - last.x, to.y - last.y) > l.cw * 1.6 && d.pick !== null;
      last = far && last ? { x: lerp(last.x, to.x, 0.3), y: lerp(last.y, to.y, 0.3) } : to;
      const c = m.colours;
      x.strokeStyle = c.mark2;
      lit = hop > 0.5 ? Math.min(days - 1, day + 1) : day;
      for (let k = standing === null ? 3 : 0; k >= 0; k--) {
        if (lit - k < 0 || !l.dots[lit - k]) continue;
        x.globalAlpha = 1 - k * 0.27;
        column(x, l, lit - k, l.dots[lit - k]);
      }
      x.globalAlpha = 1;
      const size = m.small ? 1 : 1.5;
      if (standing === null && !m.still) dust(x, topOf(l, day), (m.t - began) % (days + 3) - day, day, c.soft);
      figure(x, last.x, last.y - 3 - start * 60, size, c.mark, m.still || standing !== null ? 0 : hop, m.still ? 0 : m.t);
      tell({ day: lit, x: last.x, y: last.y - 40 * size, out: !m.still || d.pick !== null });
      return m.still ? false : hop > 0 || far || start > 0 ? true : 'calm';
    },
  };
}

/** Its column fills up under it, and takes it out through the top of the window. */
function ride(x: Ctx, l: DaysLay, m: Moment, on: { day: number; x: number; y: number }): void {
  const cols = columnsOf(l);
  const late = turns(cols.map((c) => c.h));
  const top = (m.sheet?.y ?? 0) - OVER;
  const filled = (i: number) => lerp(l.base, top, risen(m.out, late[i]));
  // The lit column loses its colour on the way.
  x.strokeStyle = m.colours.mark2;
  x.globalAlpha = 1 - clamp(m.out / 0.12);
  if (x.globalAlpha > 0 && l.dots[on.day]) {
    column(x, l, on.day, l.dots[on.day]);
    const { x: X, w } = cols[on.day];
    x.clearRect(X - 1, filled(on.day), w + 2, l.base - filled(on.day));
  }
  x.globalAlpha = 1;
  const at = topOf(l, on.day);
  const size = m.small ? 1 : 1.5;
  const settle = easeOut(m.out / 0.05);
  const stands = lerp(on.y, at.y, settle);
  const y = Math.min(stands, filled(on.day));
  // Carried off, it kicks.
  const going = clamp((stands - y) / 60);
  figure(x, lerp(on.x, at.x, settle), y - 3, size, m.colours.mark, going * (0.5 + 0.5 * Math.sin(m.out * 90)), m.t);
}

/** Kicked up where it lands. Dust, not dots: every dot is a view, and none of them goes missing. */
function dust(x: Ctx, at: { x: number; y: number }, since: number, day: number, colour: string): void {
  if (!day || since < 0 || since > 0.45) return;
  const q = since / 0.45;
  x.fillStyle = colour;
  x.globalAlpha = 1 - q;
  for (let k = 0; k < 8; k++) {
    const side = k % 2 ? 1 : -1;
    const far = 8 + noise(day * 9 + k, 80) * 26;
    x.fillRect(at.x + side * (6 + far * q), at.y - 3 - Math.sin(q * Math.PI) * (5 + noise(day * 9 + k, 81) * 14), 3, 3);
  }
  x.globalAlpha = 1;
}

/** Someone small, seen from the side: a head, a coat and two legs that swing as it hops. */
function figure(x: Ctx, X: number, Y: number, size: number, colour: string, hop: number, t: number): void {
  const breathe = hop ? 0 : Math.sin(t * 5) * 0.6;
  const swing = Math.sin(hop * Math.PI) * 6;
  x.save();
  x.translate(X, Y);
  x.scale(size, size);
  x.fillStyle = x.strokeStyle = colour;
  x.lineCap = 'round';
  x.lineWidth = 3.6;
  x.beginPath();
  x.moveTo(-1.5, -10);
  x.lineTo(-3 - swing, -1.8);
  x.moveTo(1.5, -10);
  x.lineTo(3 + swing, -1.8);
  x.stroke();
  x.beginPath();
  x.roundRect(-6.5, -22 - breathe, 13, 14 + breathe, [6, 6, 2, 2]);
  x.fill();
  x.beginPath();
  x.arc(0, -28 - breathe, 5.2, 0, 7);
  x.fill();
  x.restore();
}
