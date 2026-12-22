/**
 * The news to what everyone is arguing about. The record's orange label lifts
 * off and grows, still turning, until it is the wall. Its holes, one a source,
 * grow with it, and then it deals them out: each one leaves the ring, squares
 * up, and lies down beside the last until together they are the black board.
 */
import { LABEL, labelTurn, SPINDLE } from '../record';
import { circle, clamp, lerp, middle, reach, smooth, span, swell, type Box, type Cut } from './cut';

/** From here on the board is the real one. */
const LAID = 0.8;
/** When the first hole is dealt, how much later the last one goes, and how long each is on its way. */
const DEAL = 0.16;
const LATE = 0.34;
const FLY = 0.28;

export const news: Cut = {
  top: 'next',
  at: [0.9, 0.46],
  words: { out: [0, 0.16], in: [LAID, 0.97] },
  look: (p, { from, marks, view }) => {
    const { x, y } = middle(from);
    const label = from.w / 2;
    const r = swell(label, reach(x, y, view) + 2, span(p, 0.02, 0.97));
    const k = label ? r / label : 0;
    const holes = from.spots ?? [];
    const tiles = marks.board ? tilesOf(marks.board, holes.length, view, x) : [];
    return {
      clip: p > 0.985 ? 'all' : circle(x, y, r),
      // Nobody has to draw the record once it is all under its own label.
      parts: { board: { opacity: p < LAID ? 0 : 1 }, record: { opacity: k * LABEL > 660 ? 0 : 1 } },
      // Off the record, it is painted as often as it turns.
      lift: { x, y, k: 1 },
      over: (c, { from: old, to }) => {
        if (p >= LAID) return;
        c.save();
        // Holes are in the label. One that is dealt past its edge comes into sight as the label gets there.
        c.beginPath();
        c.arc(x, y, r, 0, 7);
        c.clip();
        c.fillStyle = old.ground;
        c.beginPath();
        c.arc(x, y, label * SPINDLE * k * (1 - span(p, 0, 0.26)), 0, 7);
        c.fill();
        c.fillStyle = to.ink;
        const turn = labelTurn(performance.now());
        const [co, si] = [Math.cos(turn), Math.sin(turn)];
        // The gaps between them close last, and then it is one board.
        const gap = 3 * (1 - span(p, LAID - 0.06, LAID - 0.01));
        holes.forEach((hole, i) => {
          const h = middle(hole);
          const [X, Y] = [(h.x - x) * k, (h.y - y) * k];
          const home = { x: x + X * co - Y * si, y: y + X * si + Y * co };
          const start = DEAL + (LATE * i) / Math.max(1, holes.length - 1);
          const q = smooth(span(p, start, start + FLY));
          // It squares up as it comes in to land, so that they do not get in each other's way.
          const flat = smooth(span(q, 0.35, 1));
          const size = (hole.w / 2) * k;
          const tile = tiles[i];
          const end = tile ? middle(tile) : home;
          c.save();
          c.translate(lerp(home.x, end.x, q), lerp(home.y, end.y, q));
          c.rotate(-0.6 * Math.sin(q * Math.PI));
          square(c, lerp(size, tile ? (tile.w - gap) / 2 : 0, flat), lerp(size, tile ? (tile.h - gap) / 2 : 0, flat), 1 - flat);
          c.restore();
        });
        c.restore();
      },
    };
  },
};

/** The part of the board that can be seen, cut into as many tiles as there are holes, the nearest to the label first. */
export function tilesOf(board: Box, n: number, view: { w: number; h: number }, near: number): Box[] {
  const top = Math.max(board.y, 0);
  const h = Math.min(board.y + board.h, view.h) - top;
  if (!n || h <= 0) return [];
  const rows = clamp(Math.round(Math.sqrt((n * h * 1.5) / Math.max(1, board.w))), 1, n);
  return Array.from({ length: rows }, (_, r) => {
    const first = Math.floor((r * n) / rows);
    const many = Math.floor(((r + 1) * n) / rows) - first;
    return Array.from({ length: many }, (_, i) => ({ x: board.x + (i * board.w) / many, y: top + (r * h) / rows, w: board.w / many, h: h / rows }));
  })
    .flat()
    .sort((a, b) => Math.abs(middle(a).x - near) - Math.abs(middle(b).x - near) || a.y - b.y);
}

/** A box about the middle, `round` 1 for as round as it goes and 0 for square. */
function square(c: CanvasRenderingContext2D, w: number, h: number, round: number): void {
  if (w <= 0 || h <= 0) return;
  const r = Math.min(w, h) * round;
  c.beginPath();
  c.moveTo(w - r, -h);
  c.arcTo(w, -h, w, h, r);
  c.arcTo(w, h, -w, h, r);
  c.arcTo(-w, h, -w, -h, r);
  c.arcTo(-w, -h, w, -h, r);
  c.closePath();
  c.fill();
}
