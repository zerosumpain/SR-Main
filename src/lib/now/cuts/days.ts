/**
 * The days to what was read. The chart overflows: from its foot each column
 * fills up solid, the best day first, goes on past its own top and out of the
 * window, and then they all widen until they touch. Twenty-eight days of paper
 * with nothing between them is a page. The dots are the colour of the next
 * ground by night and by day. Whoever is walking along the tops gets a lift
 * ($lib/now/days).
 */
import { lerp, middle, polys, smooth, span, type Box, type Cut, type Pt } from './cut';

const TURN = 0.42;
const RISE = 0.35;

/** When each column goes, 0 to 1: the highest first. */
export function turns(heights: readonly number[]): number[] {
  const order = heights.map((_, i) => i).sort((a, b) => heights[b] - heights[a] || a - b);
  const out: number[] = [];
  order.forEach((i, k) => (out[i] = k / Math.max(1, heights.length - 1)));
  return out;
}
/** How far up the window a column has filled, 0 at its foot and 1 at the top. It starts slowly, and shoots. */
export const risen = (p: number, turn: number): number => {
  const t = span(p, 0.01 + turn * TURN, 0.01 + turn * TURN + RISE);
  return t * t * (1.6 - 0.6 * t);
};
/** When the piles of the next poster come up. */
export const PILES = [0.6, 0.68] as const;
/** A little over the edge, so that nothing is left along the top. */
export const OVER = 6;

export const days: Cut = {
  top: 'next',
  words: { out: [0, 0.17], in: [0.79, 0.96] },
  look: (p, { from, marks, view }) => {
    const cols: readonly Box[] = from.spots?.length ? from.spots : Array.from({ length: 28 }, (_, i) => ({ x: ((i + 0.1) / 28) * view.w, w: (0.8 / 28) * view.w, y: from.y, h: from.h }));
    const foot = cols[0].y + cols[0].h;
    const late = turns(cols.map((c) => c.h));
    // Not through the words under them: those go first. Then evenly, all the while they widen, or half the window would open at once.
    const down = lerp(foot, view.h + OVER, span(p, 0.16, 0.66));
    const bars = cols.map((c, i): Pt[] | null => {
      const q = risen(p, late[i]);
      if (q <= 0) return null;
      // No slowing down at the end of it, or the last hair between them would stay for ever.
      const wide = span(p, 0.24 + late[i] * 0.12, 0.5 + late[i] * 0.12) ** 1.2;
      // Half way to its neighbour, and a hair more.
      const left = i ? (cols[i - 1].x + cols[i - 1].w + c.x) / 2 - 0.6 : -OVER;
      const right = i < cols.length - 1 ? (c.x + c.w + cols[i + 1].x) / 2 + 0.6 : view.w + OVER;
      const [a, b, top] = [lerp(c.x, left, wide), lerp(c.x + c.w, right, wide), lerp(foot, -OVER, q)];
      return [[a, top], [b, top], [b, down], [a, down]];
    });
    // Whoever is walking is carried out of the window by the column of the day they are on.
    const day = marks.walker?.spots?.[0];
    const carried = day ? risen(p, late[cols.findIndex((c) => Math.abs(c.x - day.x) < 1)] ?? 1) : 0;
    return {
      clip: polys(bars.filter((b) => b !== null)),
      plain: p < PILES[0],
      // The piles come up once it is one sheet, or the gaps would slice them.
      parts: { piles: { opacity: span(p, ...PILES), transform: `translateY(${Math.round(70 * (1 - smooth(span(p, PILES[0], 0.76))))}px)` } },
      ...(marks.walker && carried < 1 && { lift: { ...middle(marks.walker), k: 1, of: 'walker' } }),
    };
  },
};
