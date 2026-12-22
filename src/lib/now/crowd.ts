/**
 * The crowd: one figure for each visitor, the ones who are here now pale and
 * waving. And the sheets: one small page for each page read.
 */
import type { Again, Ctx, Moment, Painting, Size } from './clock';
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
  if (!marks) return { people: [], w };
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
  return { people, w };
}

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
  paint(x: Ctx, size: Size, lay: CrowdLay, m: Moment): Again {
    const { w, h } = size;
    const c = m.colours;
    const coats = [c.ink, c.petrol, c.rust, c.deep, c.ink, c.petrol, c.rust];
    const moved = m.still ? 1 : easeOut(m.changed / 0.9);
    // Every ten seconds a wave goes round, as it does when a crowd has been left standing.
    const wave = m.still ? -w : ((m.t % WAVE_EVERY) / 2.6) * w * 1.3 - w * 0.15;
    x.lineJoin = 'round';
    x.lineCap = 'round';
    const busy = m.still ? null : fidgets(m.t, lay.people.length);
    lay.people.forEach((p, i) => {
      const up = m.still ? 1 : easeOut((m.age - p.late * 0.7 - p.row * 0.06) / 0.9);
      if (up <= 0) return;
      const beat = Math.sin(m.t * 4.2 + p.late * 6);
      let lift = bump(p.x - wave, w * 0.055) * p.u * 0.34;
      if (p.here && !m.still) lift += Math.abs(Math.sin(m.t * 2.1 + p.late * 6)) * p.u * 0.13;
      if (m.at) lift += bump(Math.hypot(m.at.x - p.x, m.at.y - p.y), Math.max(50, p.u)) * p.u * 0.3;
      const X = lerp(p.fromX, p.x, moved);
      const Y = lerp(p.fromY, p.y, moved) + (1 - up) * h * 0.9 - lift;
      // Nobody can stand perfectly still for a day.
      const sway = m.still ? 0 : Math.sin(m.t * 0.8 + p.late * 40) * Math.min(2.2, p.u * 0.035);
      person(x, p, X + sway, Y, h, p.here ? c.paper : coats[Math.floor(p.coat * coats.length)], c.ground, m.still ? 0 : beat, p.here ? 0 : (busy?.get(i) ?? 0));
    });
    if (!lay.people.length) nobody(x, size, m);
    return m.age < 2 || m.changed < 1.2 || wave < w * 1.15 ? true : 'calm';
  },
};

function person(x: Ctx, p: Person, X: number, Y: number, h: number, colour: string, edge: string, beat: number, fidget: number): void {
  const r = p.u * 0.27;
  const wide = p.u * 0.82;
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
      x.moveTo(X + wide * 0.36, Y + r * 2);
      x.lineTo(X + wide * 0.62 + beat * p.u * 0.09, Y - r * 0.9);
      x.stroke();
    }
    x.lineWidth = line;
    x.strokeStyle = edge;
  }
  x.beginPath();
  x.roundRect(X - wide / 2, Y + r * 1.12, wide, h, [wide * 0.42, wide * 0.42, 0, 0]);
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
