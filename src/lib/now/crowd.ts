/**
 * The crowd: one figure for each visitor, the ones who are here now pale and
 * waving. And the sheets: one small page for each page read.
 */
import type { Again, Ctx, Moment, Painting, Size } from './clock';
import { curve, type Pt } from './cuts/cut';
import { bump, clamp, easeOut, lerp, noise, overshoot, tally, whole } from './maths';

export interface CrowdData {
  visitors: number;
  /** How many of them are here now. */
  here: number;
}
/** Past this the figures turn into stripes, so one starts to stand for several. */
export const crowdCap = (small: boolean): number => (small ? 180 : 400);
export const SHEET_CAP = 1500;

interface Person {
  id: number;
  x: number;
  y: number;
  /** Where it stood before the last change; below the edge if it is new. */
  fromX: number;
  fromY: number;
  /** Shoulder width. */
  u: number;
  row: number;
  coat: number;
  late: number;
  hat: number;
  here: boolean;
}
export interface CrowdLay {
  people: Person[];
  /** Who is walking up to the reader while the poster is left, and the coat they have on when they get here. */
  comes: { id: number; coat: 'ink' | 'cream' } | null;
  w: number;
}
const DEPTH = [0.62, 1.3] as const;

/** Splits `n` people into rows, more in the smaller rows at the back. Adds up to `n` whatever `n` is. */
export function rowsOf(n: number, rows: number): { count: number; scale: number }[] {
  const people = whole(n);
  const r = Math.max(1, Math.min(whole(rows), people || 1));
  const scales = Array.from({ length: r }, (_, i) => (r === 1 ? 1 : lerp(DEPTH[0], DEPTH[1], i / (r - 1))));
  const share = scales.reduce((s, v) => s + 1 / v, 0);
  let left = people;
  return scales.map((scale, i) => {
    const rest = r - i - 1;
    const count = rest === 0 ? left : Math.min(left - rest, Math.max(1, Math.round(people / scale / share)));
    left -= count;
    return { count: Math.max(0, count), scale };
  });
}

export function layCrowd(size: Size, d: CrowdData, was: CrowdLay | null, small: boolean): CrowdLay {
  const { w, h } = size;
  const { per, marks } = tally(d.visitors, crowdCap(small));
  if (!marks) return { people: [], w, comes: null };
  const rows = rowsOf(marks, Math.min(small ? 10 : 6, Math.round(Math.sqrt((marks * h) / w) * 1.05) || 1));
  // The widest a figure can be with every row still inside the poster, and no giants when hardly anyone came.
  const unit = Math.min(h * 0.4, w * 0.24, ...rows.filter((r) => r.count).map((r) => (w * 1.03) / (r.count * r.scale)));
  const old = new Map((was && was.w === w ? was.people : []).map((p) => [p.id, p]));
  const front = unit * rows[rows.length - 1].scale;
  const people: Person[] = [];
  rows.forEach((r, row) => {
    const u = unit * r.scale;
    const y = rows.length === 1 ? h - u * 1.75 : lerp(unit * 0.5, h - front * 0.98, (row / (rows.length - 1)) ** 1.08);
    const step = Math.min(w / r.count, u * 1.7);
    const left = (w - step * r.count) / 2;
    for (let j = 0; j < r.count; j++) {
      const id = row * 1000 + j;
      const x = left + (j + 0.5 + (noise(id) - 0.5) * 0.34) * step;
      const top = y + (noise(id, 2) - 0.5) * u * 0.3;
      const before = old.get(id);
      people.push({
        id, x, y: top, u, row,
        fromX: before?.x ?? x,
        fromY: before?.y ?? (was ? h * 1.2 : top),
        coat: noise(id, 3), late: noise(id, 4), hat: noise(id, 5), here: false,
      });
    }
  });
  // Who is here: spread about, from the front rows where they can be seen, and the same ones from one check to the next.
  const waving = Math.min(marks, Math.ceil(whole(d.here) / per));
  const near = people.filter((p) => p.row >= Math.floor(rows.length / 3) && p.x > w * 0.06 && p.x < w * 0.94);
  const pool = near.length >= waving ? near : people;
  [...pool].sort((a, b) => noise(a.id, 7) - noise(b.id, 7)).slice(0, waving).forEach((p) => (p.here = true));
  return { people, w, comes: was?.comes ?? null };
}

/** From here in the cut whoever is coming is the cut's to draw, and there is only ever one of them. */
export const SETS_OFF = 0.03;
const COATS = ['ink', 'petrol', 'rust', 'deep', 'ink', 'petrol', 'rust'] as const;
const coatOf = (p: Person) => (p.here ? 'paper' : COATS[Math.floor(p.coat * COATS.length)]);
/** Somebody near the front and the middle, already in the right coat if there is one. */
export function whoComes({ people, w }: CrowdLay, coat: 'ink' | 'paper'): Person | null {
  const front = Math.max(0, ...people.map((p) => p.row));
  const cost = (p: Person) => Math.abs(p.x / w - 0.5) + (front - p.row) * 0.3 + (coatOf(p) === coat ? 0 : 1);
  return people.reduce<Person | null>((best, p) => (!best || cost(p) < cost(best) ? p : best), null);
}
const [HEAD, WIDE, NECK] = [0.27, 0.82, 1.12];
/** The outline of somebody whose coat is `wide` across and whose head starts at `top`: coat, head, hat and arm, all the same way round. */
export function someone(X: number, top: number, wide: number, foot: number, hat = 0.5, waves = false): Pt[][] {
  const r = (wide / WIDE) * HEAD;
  const Y = top + r;
  const [a, b, neck, turn] = [X - wide / 2, X + wide / 2, Y + r * NECK, wide * 0.42];
  const rect = (x: number, y: number, w: number, h: number): Pt[] => [[x, y], [x + w, y], [x + w, y + h], [x, y + h]];
  const out: Pt[][] = [
    [...curve(a + turn, neck + turn, turn, turn, 0.5, 0.75, 18), ...curve(b - turn, neck + turn, turn, turn, 0.75, 1, 18), [b, foot], [a, foot]],
    curve(X, Y, r, r, 0, 1, 36),
  ];
  if (hat > 0.72) out.push(curve(X, Y - r * 1.02, r * 0.42, r * 0.42, 0, 1, 20));
  else if (hat < 0.16) out.push(rect(X - r * 0.8, Y - r * 1.6, r * 1.6, r * 1.1), rect(X - r * 1.35, Y - r * 0.72, r * 2.7, r * 0.3));
  if (waves) {
    const [from, to] = armOf(X, Y, wide / WIDE, 0);
    const [fat, up] = [(wide / WIDE) * 0.085, Math.atan2(to[1] - from[1], to[0] - from[0]) / (Math.PI * 2)];
    out.push([...curve(...to, fat, fat, up - 0.25, up + 0.25, 10), ...curve(...from, fat, fat, up + 0.25, up + 0.75, 10)]);
  }
  return out;
}
const armOf = (X: number, Y: number, u: number, beat: number): [Pt, Pt] => [[X + u * WIDE * 0.36, Y + u * HEAD * 2], [X + u * WIDE * 0.62 + beat * u * 0.09, Y - u * HEAD * 0.9]];

const WAVE_EVERY = 10;
/** A handful at a time bob, look round or lift a hat, whatever the size of the crowd. */
const FIDGETS = 7;
const FIDGET_S = 1.5;
/** Who is fidgeting at `t`, and how far through it they are, 0..1 and back. */
export function fidgets(t: number, n: number): Map<number, number> {
  const out = new Map<number, number>();
  for (let j = 0; j < Math.min(FIDGETS, n); j++) {
    const at = t / FIDGET_S + j / FIDGETS;
    const go = Math.floor(at);
    out.set(Math.floor(noise(go * 7 + j, 21) * n), Math.sin((at - go) * Math.PI));
  }
  return out;
}

export const crowd: Painting<CrowdData, CrowdLay> = {
  lay: (size, d, was, m) => layCrowd(size, d, was, m.small),
  /** By night the next ground is ink, by day it is pale. Asked once, as a cut begins, and then it is the same person until it is over. */
  mark({ w, h }, lay, _d, { dark }) {
    const coat = dark ? 'ink' : 'paper';
    const p = whoComes(lay, coat);
    lay.comes = p && { id: p.id, coat: dark ? 'ink' : 'cream' };
    const u = p?.u ?? Math.min(h * 0.4, w * 0.24);
    const [X, Y] = p ? [p.x, p.y] : [w / 2, h - u * 1.75];
    const [wide, r] = [u * WIDE, u * HEAD];
    return {
      x: X - wide / 2, y: Y - r, w: wide, h: h - Y + r,
      lines: someone(X, Y - r, wide, Y + h * 2, p?.hat, p?.here),
      ...(p?.here && { spots: [{ x: armOf(X, Y, u, 0)[0][0], y: armOf(X, Y, u, 0)[0][1], w: 0, h: 0 }] }),
    };
  },
  paint(x: Ctx, size: Size, lay: CrowdLay, m: Moment): Again {
    const { w, h } = size;
    const c = m.colours;
    // Whoever is coming stands still for a moment and comes to the front in the right coat. Then the cut has them, and the rest make way.
    const comes = m.out > 0 && lay.comes ? (lay.people.find((p) => p.id === lay.comes?.id) ?? null) : null;
    const steady = clamp(1 - m.out / 0.025);
    const front = { X: 0, Y: 0, beat: 0 };
    // Already there, in the right coat as near as makes no difference.
    const ready = !!comes && comes.row === lay.people[lay.people.length - 1].row && coatOf(comes) === (lay.comes?.coat === 'ink' ? 'ink' : 'paper');
    const moved = m.still ? 1 : easeOut(m.changed / 0.9);
    // Every ten seconds a wave goes round, as it does when a crowd has been left standing.
    const wave = m.still ? -w : ((m.t % WAVE_EVERY) / 2.6) * w * 1.3 - w * 0.15;
    x.lineJoin = 'round';
    x.lineCap = 'round';
    const busy = m.still ? null : fidgets(m.t, lay.people.length);
    lay.people.forEach((p, i) => {
      const up = m.still ? 1 : easeOut((m.age - p.late * 0.7 - p.row * 0.06) / 0.9);
      if (up <= 0 || (p === comes && m.out >= SETS_OFF)) return;
      const calm = p === comes ? steady : 1;
      const beat = calm * Math.sin(m.t * 4.2 + p.late * 6);
      let lift = bump(p.x - wave, w * 0.055) * p.u * 0.34;
      if (p.here && !m.still) lift += Math.abs(Math.sin(m.t * 2.1 + p.late * 6)) * p.u * 0.13;
      if (m.at) lift += bump(Math.hypot(m.at.x - p.x, m.at.y - p.y), Math.max(50, p.u)) * p.u * 0.3;
      let X = lerp(p.fromX, p.x, moved);
      if (comes && p !== comes) X += aside(X - comes.x, comes.u, m.out, w);
      const Y = lerp(p.fromY, p.y, moved) + (1 - up) * h * 0.9 - lift * calm;
      // Nobody can stand perfectly still for a day.
      const sway = m.still ? 0 : calm * Math.sin(m.t * 0.8 + p.late * 40) * Math.min(2.2, p.u * 0.035);
      person(x, p, X + sway, Y, h, c[ready && p === comes && lay.comes ? lay.comes.coat : coatOf(p)], c.ground, m.still ? 0 : beat, p.here ? 0 : calm * (busy?.get(i) ?? 0));
      if (p === comes) Object.assign(front, { X: X + sway, Y, beat });
    });
    if (comes && lay.comes && !ready && m.out < SETS_OFF) {
      const { X, Y, beat } = front;
      x.globalAlpha = 1 - steady;
      person(x, comes, X, Y, h, c[lay.comes.coat], c.ground, beat, 0);
      x.globalAlpha = 1;
    }
    if (!lay.people.length) nobody(x, size, m);
    return m.age < 2 || m.changed < 1.2 || wave < w * 1.15 ? true : 'calm';
  },
};

/** How far somebody `off` to one side shuffles to let a coat past that is getting wider. */
function aside(off: number, u: number, out: number, w: number): number {
  const room = lerp(0, w * 0.5, clamp(out / 0.7)) + u * 0.4 * clamp(out * 8);
  return Math.sign(off) * Math.max(0, room - Math.abs(off)) * 0.45;
}

function person(x: Ctx, p: Person, X: number, Y: number, h: number, colour: string, edge: string, beat: number, fidget: number): void {
  const r = p.u * HEAD;
  const wide = p.u * WIDE;
  const line = Math.max(1.5, p.u * 0.045);
  // The one with a hat lifts it, the others look one way or hop.
  const hatted = p.hat < 0.16;
  const looks = !hatted && p.coat > 0.5 ? fidget * r * (p.late > 0.5 ? 0.45 : -0.45) : 0;
  const lift = hatted ? fidget * r * 0.9 : 0;
  if (!hatted && !looks) Y -= fidget * p.u * 0.24;
  x.fillStyle = colour;
  x.strokeStyle = edge;
  x.lineWidth = line;
  if (p.here) {
    // The arm goes up behind the head, edge first and then the sleeve.
    for (const [width, ink] of [[p.u * 0.17 + line * 2, edge], [p.u * 0.17, colour]] as const) {
      x.lineWidth = width;
      x.strokeStyle = ink;
      x.beginPath();
      const [from, to] = armOf(X, Y, p.u, beat);
      x.moveTo(...from);
      x.lineTo(...to);
      x.stroke();
    }
    x.lineWidth = line;
    x.strokeStyle = edge;
  }
  x.beginPath();
  x.roundRect(X - wide / 2, Y + r * NECK, wide, h, [wide * 0.42, wide * 0.42, 0, 0]);
  x.stroke();
  x.fill();
  x.beginPath();
  if (p.hat > 0.72) x.arc(X + looks * 0.6, Y - r * 1.02, r * 0.42, 0, 7);
  else if (hatted) x.rect(X - r * 0.8, Y - r * 1.6 - lift, r * 1.6, r * 1.1);
  x.stroke();
  x.fill();
  x.beginPath();
  x.arc(X + looks, Y, r, 0, 7);
  x.stroke();
  x.fill();
  if (hatted) {
    x.beginPath();
    x.rect(X - r * 1.35, Y - r * 0.72 - lift, r * 2.7, r * 0.3);
    x.fill();
  }
}

/** A nought is a real answer: an empty square and one outline, for whoever is reading this. */
function nobody(x: Ctx, size: Size, m: Moment): void {
  const u = Math.min(size.h * 0.4, size.w * 0.24);
  const r = u * 0.27;
  const X = size.w / 2;
  const Y = size.h - u * 1.75;
  x.save();
  x.strokeStyle = m.colours.text;
  x.lineWidth = Math.max(3, u * 0.035);
  x.setLineDash([u * 0.09, u * 0.09]);
  x.lineDashOffset = m.still ? 0 : -m.t * 12;
  x.beginPath();
  x.arc(X, Y, r, 0, 7);
  x.stroke();
  x.beginPath();
  x.roundRect(X - u * 0.41, Y + r * 1.25, u * 0.82, size.h, [u * 0.34, u * 0.34, 0, 0]);
  x.stroke();
  x.restore();
}

interface SheetsLay {
  marks: number;
  had: number;
  across: number;
  cell: number;
}
const TALL = 11 / 8.5;

/** How many sheets go in a row so that all of them fit the box. */
export function sheetsAcross(size: Size, marks: number): { across: number; cell: number } {
  const fit = Math.ceil(Math.sqrt((Math.max(1, marks) * TALL * size.w) / Math.max(1, size.h)));
  let across = Math.max(1, fit);
  // Part rows make the first answer a little short at times; a few steps settle it.
  for (let i = 0; i < 12 && Math.ceil(marks / across) * (size.w / across) * TALL > size.h; i++) across++;
  return { across, cell: Math.min(18, size.w / across) };
}

export const sheets: Painting<number, SheetsLay> = {
  lay(size, views, was) {
    const { marks } = tally(views, SHEET_CAP);
    return { marks, had: was?.marks ?? marks, ...sheetsAcross(size, marks) };
  },
  paint(x: Ctx, _size: Size, lay: SheetsLay, m: Moment): Again {
    const { cell, marks } = lay;
    const across = Math.max(lay.across, Math.floor(_size.w / cell));
    const tall = cell * TALL;
    const gap = Math.min(2.5, cell * 0.22);
    const quick = Math.min(3, 900 / Math.max(1, marks)) / 1000;
    x.fillStyle = m.colours.mark;
    for (let i = 0; i < marks; i++) {
      const landed = m.still ? 1 : easeOut((m.age - i * quick) / 0.5);
      if (landed <= 0) break;
      const fresh = i >= lay.had && !m.still ? overshoot((m.changed - (i - lay.had) * 0.08) / 0.9) : 1;
      // Every so often a page gets turned.
      const beat = Math.floor(m.t / 1.4 + noise(i, 3));
      const turning = m.still || noise(i + beat * 31, 5) < 0.985 ? 1 : Math.abs(Math.cos(clamp((m.t / 1.4 + noise(i, 3)) % 1) * Math.PI));
      const X = (i % across) * cell;
      const Y = Math.floor(i / across) * tall - (1 - landed) * 30 - (1 - fresh) * 60;
      x.globalAlpha = Math.min(1, landed * 2);
      x.fillRect(X + ((cell - gap) * (1 - turning)) / 2, Y, (cell - gap) * turning, tall - gap);
    }
    x.globalAlpha = 1;
    return m.age < 2.2 || m.changed < 2 ? true : marks ? 'calm' : false;
  },
};
