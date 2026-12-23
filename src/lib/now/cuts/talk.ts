/**
 * The arguments to the calls. Every flap on the board turns over to a blank,
 * and the blanks are the next wall: they fall a row at a time, reading order,
 * and then the board itself swells over its orange frame. The lamps it
 * knocks loose are what the number is made of.
 */
import { bars, type Bar } from '../marks';
import { noise } from '../maths';
import { fade } from '../palette';
import { box, clamp, lerp, middle, polys, smooth, span, type Box, type Cut, type Pt } from './cut';

/** How long a lamp takes to get to its place in the number. */
const FLY = 0.42;
const LANDED = 0.9;
const WORDS_IN = 0.78;

export const talk: Cut = {
  top: 'next',
  at: [0.5, 0.55],
  words: { out: [0.05, 0.24], in: [WORDS_IN, 0.96] },
  look: (p, { from, marks, view, small }) => {
    const board = seen(from, view);
    const share = clamp((board.w * board.h) / (view.w * view.h));
    // A full board nearly fills the window already. One with little on it has further to go, so it sets off sooner.
    const swells = lerp(0.03, 0.52, share);
    const tile = view.w / (small ? 6 : 14);
    const cols = Math.max(1, Math.round(board.w / tile));
    const rows = Math.max(1, Math.round(board.h / (tile * 1.42)));
    const [w, h] = [board.w / cols, board.h / rows];
    /** When the flap in this place begins to fall. They have all fallen when the board begins to swell. */
    const falls = (c: number, r: number) => 0.04 * share + swells * 0.62 * (0.72 * (r / Math.max(1, rows - 1)) + 0.28 * (c / Math.max(1, cols - 1)));
    const fallen = (c: number, r: number) => span(p, falls(c, r), falls(c, r) + swells * 0.3);

    const open: Pt[][] = [];
    const flaps: { x: number; y: number; q: number }[] = [];
    if (p < swells)
      for (let r = 0; r < rows; r++)
        for (let c = 0; c < cols; c++) {
          const q = fallen(c, r);
          if (q <= 0) continue;
          const [x, y] = [board.x + c * w, board.y + r * h];
          // They lie a hair over each other once they are down, or the board would show in the joins.
          const lap = q < 1 ? 0 : 0.6;
          const down = y + edge(q) * h + lap;
          open.push([[x - lap, y - lap], [x + w + lap, y - lap], [x + w + lap, down], [x - lap, down]]);
          if (q < 1) flaps.push({ x, y, q });
        }
    const out = span(p, swells, 0.97) ** lerp(0.62, 1.1, share);
    const clip = p > 0.985 ? 'all' : p < swells ? polys(open) : box(lerp(board.x, 0, out), lerp(board.y, 0, out), lerp(board.x + board.w, view.w, out), lerp(board.y + board.h, view.h, out));

    const number = marks.number;
    const lit = Object.keys(marks).filter((k) => k.startsWith('lamp')).sort().flatMap((k) => marks[k].spots ?? []);
    const starts = lit.length ? lit : Array.from({ length: cols * rows }, (_, i) => ({ x: board.x + ((i % cols) + 0.5) * w - 4, y: board.y + (Math.floor(i / cols) + 0.5) * h - 4, w: 8, h: 8 }));
    const to = number?.lines ?? [];
    const n = to.length ? Math.max(starts.length, to.length) : 0;
    return {
      clip,
      plain: p < WORDS_IN,
      parts: { list: { opacity: 1 - span(p, 0.05, 0.24) } },
      // The number's own painting keeps out of the way until every mark is in its place.
      ...(number && { lift: { ...middle(number), k: 1, of: 'number' } }),
      over: (x, c) => {
        const half = h / 2;
        for (const f of flaps) {
          // The old top half on its way down, and then its back, which is the new wall, a little in its own shade.
          const at = edge(f.q) * h;
          x.fillStyle = f.q < 0.5 ? c.from.ink : fade(c.to.text, 0.14 * (1 - f.q));
          x.fillRect(f.x + 1, f.y + Math.min(at, half), w - 2, Math.abs(half - at));
          if (f.q >= 0.5) continue;
          x.fillStyle = fade(c.from.cream, 0.22);
          x.fillRect(f.x + 1, f.y + at, w - 2, half - at);
        }
        const fat = number?.spots?.[0]?.h ?? 0;
        const [orange, turned]: Bar[][] = [[], []];
        const round: [number, number, number][] = [];
        for (let i = 0; i < n; i++) {
          const lamp = starts[Math.floor((i * starts.length) / n)];
          const [a, b] = to[Math.floor((i * to.length) / n)];
          const s = middle(lamp);
          const leaves = falls(clamp(Math.floor((s.x - board.x) / w), 0, cols - 1), clamp(Math.floor((s.y - board.y) / h), 0, rows - 1)) + noise(i, 3) * 0.05;
          if (p <= leaves) continue;
          const q = smooth(span(p, leaves, Math.min(LANDED, leaves + FLY)));
          const [ex, ey] = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
          // Up a little as it comes loose, and round once as it falls. On the way it turns from a lamp into a mark.
          const X = lerp(s.x, ex, q);
          const Y = lerp(s.y, ey, q) - Math.sin(q * Math.PI) * 26;
          if (q < 0.04) {
            round.push([X, Y, lamp.w / 2]);
            continue;
          }
          const turn = Math.atan2(b[1] - a[1], b[0] - a[0]) - (1 - q) * 2.2;
          const long = lerp(lamp.w * 0.9, Math.hypot(b[0] - a[0], b[1] - a[1]), q) / 2;
          const thick = (lerp(lamp.w * 0.9, fat, q) / 2) * Math.max(0.2, Math.abs(Math.cos(q * Math.PI)));
          (q < 0.5 ? orange : turned).push([X, Y, Math.cos(turn) * long, Math.sin(turn) * long, -Math.sin(turn) * thick, Math.cos(turn) * thick]);
        }
        x.fillStyle = c.from.orange;
        bars(x, orange);
        x.beginPath();
        for (const [X, Y, r] of round) {
          x.moveTo(X + r, Y);
          x.arc(X, Y, r, 0, 7);
        }
        x.fill();
        x.fillStyle = c.to.text;
        bars(x, turned);
      },
    };
  },
};

/** How far down a flap has uncovered what is behind it: the top half falls to the middle, and then on to the foot. */
const edge = (q: number): number => (1 - Math.cos(clamp(q) * Math.PI)) / 2;
function seen(b: Box, view: { w: number; h: number }): Box {
  const [x, y] = [clamp(b.x, 0, view.w - 1), clamp(b.y, 0, view.h - 1)];
  return { x, y, w: clamp(b.x + b.w, x + 1, view.w) - x, h: clamp(b.y + b.h, y + 1, view.h) - y };
}
