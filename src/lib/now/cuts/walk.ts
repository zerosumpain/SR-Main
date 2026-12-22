/**
 * The walk to me. The black dot is where the walking has got to, so that is
 * where I am: its middle turns orange and starts to beat, the dot opens until
 * it is the ground of the next poster, and the small heart in it goes to its
 * place and grows to its size. Its figure waits until it is there.
 */
import { PIP, TURNED } from '../walk';
import { circle, lerp, middle, put, reach, smooth, span, zoom, type Cut } from './cut';

export const walk: Cut = {
  top: 'next',
  length: 1.1,
  // Once there is room for all of them.
  words: { in: [0.8, 0.95] },
  look: (p, { from, to, view }) => {
    const a = middle(from);
    const dot = from.w / 2;
    // At first only the middle of the dot changes colour, and the painting does that.
    if (p < TURNED) return { clip: 'nothing' };
    const q = span(p, TURNED, 0.98);
    const all = reach(a.x, a.y, view) + 2;
    const r = lerp(dot, all, q ** 1.2);
    if (!to) return { clip: circle(a.x, a.y, r) };
    const b = middle(to);
    // It sets off as the dot has room for it, and is home a little before the dot has filled the window.
    const go = smooth(span(r, dot, all * 0.72));
    const heart = zoom(dot * PIP, to.w / 2, smooth(span(q, 0, 0.8)));
    return { clip: circle(a.x, a.y, r), parts: { heart: { transform: put(lerp(a.x, b.x, go), lerp(a.y, b.y, go), b, heart / (to.w / 2)) } } };
  },
};
