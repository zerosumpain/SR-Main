/**
 * A pile of paper, seen from a corner: one pile a page, one sheet for so many
 * views. The top sheet is the cover. A pile is never quite at rest: a breath
 * goes up it now and then, and it fans open under a pointer.
 */
import type { Again, Ctx, Moment, Painting, Size } from './clock';
import { bump, clamp, easeOut, lerp, noise, tally, whole } from './maths';
import { PILES } from './cuts/days';
import { TAKEN } from './cuts/read';
import { fade } from './palette';

/** The tallest pile a poster has room for. */
export const PILE_CAP = 70;

export interface PileData {
  sheets: number;
  /** Which pile this is, so no two are the same shape. */
  index: number;
  /** Its cover is what the next poster is folded up in ($lib/now/cuts/read), on this layout. */
  goes?: 'wide' | 'small' | 'both';
}
/** What one sheet stands for: the same for every pile, worked out from the tallest. */
export const sheetWorth = (views: readonly number[]): number => tally(Math.max(0, ...views), PILE_CAP).per;
export const sheetsIn = (views: number, per: number): number => (whole(views) ? Math.max(1, Math.round(views / per)) : 0);

interface PileLay {
  sheets: number;
  had: number;
  /** Half the width and half the height of a sheet lying flat, and from one to the next. */
  dx: number;
  dy: number;
  step: number;
}
const AIR = 26;
/** How far to one side a sheet lies, in halves of its width. */
const leanOf = (i: number, index: number): number => (noise(i + index * 99) - 0.5) * 0.07;

/** The cover has left the pile, and the cut is drawing it. A little after it does, so that there is always one of them. */
const GONE = TAKEN + 0.01;

export const pile: Painting<PileData, PileLay> = {
  lay({ w, h }, d, was) {
    const sheets = Math.min(whole(d.sheets), PILE_CAP * 2);
    const dx = Math.max(4, w / 2 - 6);
    const dy = dx * 0.34;
    return { sheets, had: was?.sheets ?? sheets, dx, dy, step: clamp((h - dy * 2 - AIR) / Math.max(1, sheets), 0.6, 7) };
  },
  /** The cover. */
  mark: ({ w, h }, l, d) => {
    const y = h - l.dy - 3 - (l.sheets - 1) * l.step;
    return { x: w / 2 + leanOf(l.sheets - 1, d.index) * l.dx - l.dx, y: y - l.dy, w: l.dx * 2, h: l.dy * 2 };
  },
  paint(x: Ctx, { w, h }: Size, l: PileLay, m: Moment, d: PileData): Again {
    const c = m.colours;
    const middle = w / 2;
    const base = h - l.dy - 3;
    // The ground may be dark or light, the paper never is.
    const edge = fade(c.ink, 0.72);
    const cover = d.index === 0 ? c.mark : c.mark2;
    // A breath every few seconds, each pile in its own time.
    const beat = (m.t + d.index * 1.3) % 6.5;
    const breath = m.still ? -99 : (beat / 1.5) * l.sheets * 1.3 - 6;
    const at = m.at && !m.still ? clamp((base - m.at.y) / l.step, 0, l.sheets) : null;
    x.lineWidth = 1.3;
    x.lineJoin = 'round';
    if (!l.sheets) return false;
    const gone = m.out > GONE && (d.goes === 'both' || d.goes === (m.small ? 'small' : 'wide'));
    for (let i = 0; i < l.sheets; i++) {
      const wait = i >= l.had ? m.changed - (i - l.had) * 0.09 : m.age - i * 0.011 - d.index * 0.1;
      const q = m.still ? 1 : easeOut(wait / 0.7);
      if (q <= 0) break;
      const lift = bump(i - breath, 5) * 3.2;
      // Fanned open where the pointer is: the sheets above it ride up.
      const open = at === null ? 0 : (clamp((i - at) / 5 + 0.5) - 0.5) * 16;
      const side = leanOf(i, d.index) * l.dx + bump(i - breath, 7) * (i % 2 ? 2.5 : -2.5);
      const y = base - i * l.step - lift - open - (1 - q) * 150;
      const top = i === l.sheets - 1 && !gone;
      const cx = middle + side;
      x.globalAlpha = Math.min(1, q * 1.6);
      if (top) sheetCover(x, cx, y - (m.still ? 0 : (Math.sin(m.t * 1.5 + d.index) + 1) * 2.2), l, cover, c.ground, edge);
      else {
        x.fillStyle = c.paper;
        x.strokeStyle = edge;
        diamond(x, cx, y, l.dx, l.dy);
        x.fill();
        x.stroke();
      }
    }
    x.globalAlpha = 1;
    if (m.into < PILES[0]) return 'rare';
    return m.age < 2.4 || m.changed < 2 || m.at ? true : 'calm';
  },
};
function diamond(x: Ctx, X: number, Y: number, dx: number, dy: number): void {
  x.beginPath();
  x.moveTo(X - dx, Y);
  x.lineTo(X, Y - dy);
  x.lineTo(X + dx, Y);
  x.lineTo(X, Y + dy);
  x.closePath();
}
function sheetCover(x: Ctx, X: number, Y: number, l: PileLay, colour: string, ground: string, edge: string): void {
  x.fillStyle = colour;
  x.strokeStyle = edge;
  diamond(x, X, Y, l.dx, l.dy);
  x.fill();
  x.stroke();
  // Three lines of writing, lying the way the paper lies.
  x.strokeStyle = ground;
  x.lineWidth = Math.max(2, l.dx * 0.045);
  x.beginPath();
  for (const [k, long] of [[0, 0.5], [1, 0.5], [2, 0.32]]) {
    const sx = X - l.dx * lerp(0.42, 0.06, k / 2);
    const sy = Y + l.dy * lerp(0.08, 0.44, k / 2);
    x.moveTo(sx, sy);
    x.lineTo(sx + l.dx * long, sy - l.dy * long);
  }
  x.stroke();
  x.lineWidth = 1.3;
}
