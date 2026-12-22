/**
 * The workflows to the question and the answer. The cloth is pulled up to the
 * top of the window and parts like a bead curtain, exactly where the two
 * colours behind it meet. Every thread is one of the week's runs all the way:
 * they are pushed aside, never fewer.
 */
import { curtain, gap } from './curtain';
import { middle, polys, type Cut } from './cut';

export const cloth: Cut = {
  top: 'next',
  at: [0.5, 0.6],
  look: (p, { from, view, small }) => {
    const c = curtain(p, from, view, small);
    const open = c.half((small ? view.w : view.h) / 2) > 0;
    return { clip: p > 0.985 ? 'all' : open ? polys([gap(c, view, small)]) : 'nothing', lift: { ...middle(from), k: 1 } };
  },
};
