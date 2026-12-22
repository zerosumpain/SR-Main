/**
 * The workflows to the question and the answer. The cloth parts like a bead
 * curtain, exactly where the two colours behind it meet. Every thread is one of
 * the week's runs all the way: they are pushed aside, never fewer.
 */
import { stripes } from '../brush';
import { curtain, gap, LIFTS } from './curtain';
import { middle, polys, type Cut, type Pt } from './cut';

export const cloth: Cut = {
  top: 'next',
  at: [0.5, 0.6],
  // The rail goes up through them. It waits until they have gone (LIFTS).
  words: { out: [0, LIFTS] },
  look: (p, { from, view, small }) => {
    const c = curtain(p, from, view, small);
    const open = c.half((small ? view.w : view.h) / 2) > 0;
    const hole = gap(c, view, small);
    // With the words gone there is only a plain wall behind the threads, so it is painted there, and not cut out.
    const painted = open && p > LIFTS && p <= 0.985 && from.w > 0;
    return {
      clip: p > 0.985 ? 'all' : open ? polys([hole]) : 'nothing',
      lift: { ...middle(from), k: 1 },
      ...(painted && {
        painted,
        over: (x, { from: old }) => {
          const n = hole.length / 2;
          const other = hole.slice(n).reverse();
          // Where it has not parted yet the two sides meet, and one goes a little under the other.
          const one = hole.slice(0, n).map((a, i): Pt => (a[0] === other[i][0] && a[1] === other[i][1] ? [a[0] + (small ? 0 : 1), a[1] + (small ? 1 : 0)] : a));
          const wall = (l: readonly Pt[], at: number) => stripes(x, l, l.map(([a, b]): Pt => (small ? [a, at] : [at, b])));
          x.globalCompositeOperation = 'destination-over';
          x.fillStyle = old.ground;
          wall(one, 0);
          wall(other, small ? view.h : view.w);
          const top = Math.max(0, c.rail) + 1;
          x.fillRect(0, 0, small ? top : view.w, small ? view.h : top);
          x.globalCompositeOperation = 'source-over';
        },
      }),
    };
  },
};
