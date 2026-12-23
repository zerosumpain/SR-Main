/**
 * What was read to the news. The cover comes off one of the piles, turns over,
 * and unfolds like a map, once across and once down, until there is no window
 * left round it. What was folded up inside is the next poster. On a phone the
 * record's place is below the window, so it is printed on the map where it can
 * be seen, and slides down to its place as the map gets there.
 */
import { lerp, middle, polys, put, smooth, span, type Cut, type Pt } from './cut';

/** When the cover leaves the pile, which is once nobody is still reading the names under it. */
export const TAKEN = 0.09;
/** When it faces the reader, and when each half is folded out. */
const FACING = 0.33;
const ACROSS = [0.31, 0.56] as const;
const DOWN = [0.53, 0.95] as const;
/** On a phone they come out from behind instead, or they would lie over the record. */
const BEHIND = [[0.34, 0.52], [0.51, 0.91]] as const;
/** When the record is on its way from the map to its place. */
const SLIDES = [0.7, 0.9] as const;
/** The writing on a cover, as $lib/now/paper draws it: how far down it a line is, and how long. */
const WRITING = [[0.29, 0.5], [0.5, 0.5], [0.71, 0.32]] as const;

const between = (a: Pt, b: Pt, t: number): Pt => [lerp(a[0], b[0], t), lerp(a[1], b[1], t)];

export const read: Cut = {
  top: 'next',
  words: { out: [0, 0.13], in: [0.87, 0.99] },
  look: (p, { from, to, marks, view, small }) => {
    // Its rim is an eighth wider than the disc.
    const fits = to && small ? Math.min(1, (view.w * 0.84) / (to.w * 1.12)) : 1;
    const gone = smooth(span(p, ...SLIDES));
    const parts = to && small ? { record: { transform: put(lerp(view.w / 2, middle(to).x, gone), lerp(view.h * 0.4, middle(to).y, gone), middle(to), lerp(fits, 1, gone)) } } : undefined;
    if (p < TAKEN) return { clip: 'nothing', parts };
    const pile = (small ? marks.low : null) ?? marks.cover ?? from;
    const mirrored = pile.x + pile.w / 2 > view.w / 2;
    // The whole map, as it would lie if all of it were folded out: a little askew, until it is the window.
    const home = smooth(span(p, FACING - 0.03, 0.93));
    const tilt = lerp(mirrored ? 0.05 : -0.05, 0, smooth(span(p, 0.7, 0.95)));
    const [W, H] = [view.w * lerp(0.87, 1.02, home), view.h * lerp(0.87, 1.02, home)];
    const at = (u: number, v: number): Pt => {
      const [x, y] = [(mirrored ? 0.5 - u : u - 0.5) * W, (v - 0.5) * H];
      return [view.w / 2 + x * Math.cos(tilt) - y * Math.sin(tilt), view.h / 2 + x * Math.sin(tilt) + y * Math.cos(tilt)];
    };

    if (p < FACING) {
      const t = span(p, TAKEN, FACING);
      const go = smooth(t);
      const turn = Math.PI * smooth(span(t, 0.1, 0.8));
      // Lying down, a sheet's top left corner is the one on the left and its top right one is at the back.
      const { x, y, w, h } = pile;
      const flat: Pt[] = [[x, y + h / 2], [x + w / 2, y], [x + w, y + h / 2], [x + w / 2, y + h]];
      const up: Pt[] = mirrored ? [at(0.5, 0), at(0, 0), at(0, 0.5), at(0.5, 0.5)] : [at(0, 0), at(0.5, 0), at(0.5, 0.5), at(0, 0.5)];
      const [a, b, c, d] = flat.map((f, i) => between(f, up[i], go));
      const [thin, near] = [Math.cos(turn), Math.sin(turn) * 0.16];
      /** A place on the sheet, which is turning about the line down its middle. The edge coming round is nearer, so longer. */
      const on = (u: number, v: number): Pt => {
        const s = (u - 0.5) * thin + 0.5;
        const l = (v - 0.5) * (1 + (u - 0.5) * 2 * near) + 0.5;
        return between(between(a, b, s), between(d, c, s), l);
      };
      const sheet = [on(0, 0), on(1, 0), on(1, 1), on(0, 1)];
      if (thin <= 0) return { clip: polys([sheet]), parts };
      return {
        clip: 'nothing',
        parts,
        over: (x, c) => {
          x.fillStyle = marks.orange ? c.from.mark : c.from.mark2;
          trace(x, sheet);
          x.fill();
          x.strokeStyle = c.from.ground;
          x.lineWidth = Math.max(2, Math.hypot(sheet[3][0] - sheet[0][0], sheet[3][1] - sheet[0][1]) * 0.04);
          x.beginPath();
          for (const [v, long] of WRITING) {
            x.moveTo(...on(0.22, v));
            x.lineTo(...on(0.22 + long, v));
          }
          x.stroke();
        },
      };
    }

    // Each flap lies on the part before it, comes up off it towards the reader and goes down on the far side.
    const [u, v] = small ? BEHIND.map(([a, b]) => lerp(0.5, 1, smoothish(span(p, a, b)))) : [ACROSS, DOWN].map(([a, b]) => smoothish(span(p, a, b)));
    const away = small ? -1 : 1;
    const nearU = Math.sin(u * Math.PI) * 0.09 * away;
    const nearV = Math.sin(v * Math.PI) * 0.07 * away;
    const side: Pt[] = [at(0.5, 0), at(u, -nearU / 2), at(u, 0.5 + nearU / 2), at(0.5, 0.5)];
    const foot: Pt[] = [at(0, 0.5), at(-nearV, v), at(1 + nearV, v), at(1, 0.5)];
    const sheets: Pt[][] = [[at(0, 0), at(0.5, 0), at(0.5, 0.5), at(0, 0.5)]];
    if (u > 0.5) sheets.push(side);
    if (v > 0.5) sheets.push(foot);
    return {
      parts,
      clip: polys(sheets.map((l) => (mirrored ? [...l].reverse() : l))),
      over: (x, c) => {
        // The back of a flap is darker, and so is its front until the light is on it again.
        x.fillStyle = c.to.deep;
        for (const [q, flap] of [[u, side], [v, foot]] as const) {
          if (q <= (small ? 0.5 : 0) || q >= 1) continue;
          x.globalAlpha = q < 0.5 ? 1 : 1 - span(q, 0.5, 1);
          trace(x, flap);
          x.fill();
        }
        // The folds stay in the paper for a while.
        x.strokeStyle = c.to.deep;
        x.lineWidth = 3;
        x.globalAlpha = 1 - span(p, 0.76, 0.92);
        x.beginPath();
        if (u > 0.5) x.moveTo(...at(0.5, 0)), x.lineTo(...at(0.5, v > 0.5 ? v : 0.5));
        if (v > 0.5) x.moveTo(...at(0, 0.5)), x.lineTo(...at(1, 0.5));
        x.stroke();
        x.globalAlpha = 1;
      },
    };
  },
};
/** Nearly even, so that half the window does not come down all at once. */
const smoothish = (t: number): number => lerp(t, smooth(t), 0.15);
function trace(x: CanvasRenderingContext2D, l: readonly Pt[]): void {
  x.beginPath();
  l.forEach(([a, b], i) => (i ? x.lineTo(a, b) : x.moveTo(a, b)));
  x.closePath();
}
