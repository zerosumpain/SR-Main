/** The cuts any pair can use: a circle out of the marked thing, a strip through it, or the old poster closing on it; and the two for posters with nothing to cut with. */
import { box, circle, lerp, middle, reach, smooth, span, swell, type Cut } from './cut';

type At = readonly [number, number];

export const iris = (at?: At): Cut => ({
  top: 'next',
  at,
  look: (p, { from, view }) => {
    const { x, y } = middle(from);
    // Out of a dot it is there at once at the dot's own size.
    return { clip: circle(x, y, swell(Math.min(from.w, from.h) / 2, reach(x, y, view) + 2, p)) };
  },
});

/** A strip right across the view, through the middle of the thing, that widens both ways. */
export const band = (way: 'across' | 'down', at?: At): Cut => ({
  top: 'next',
  at,
  look: (p, { from, view }) => {
    const q = smooth(p);
    const { x, y } = middle(from);
    return { clip: way === 'across' ? box(0, lerp(y, 0, q), view.w, lerp(y, view.h, q)) : box(lerp(x, 0, q), 0, lerp(x, view.w, q), view.h) };
  },
});

/** The poster being left closes on a point. */
export const shrink = (at?: At): Cut => ({
  top: 'this',
  at,
  look: (p, { from, view }) => {
    const { x, y } = middle(from);
    return { clip: circle(x, y, swell(0, reach(x, y, view) + 2, 1 - p)) };
  },
});

/**
 * Out of a poster that isn't answering. The dash that says so stays exactly
 * where it is and lengthens, to the near side first: the sentence is on the
 * other one, and a line through it would strike it out. That way it goes once
 * the words have gone. Then the line it has become opens.
 */
export const dash: Cut = {
  top: 'next',
  words: { out: [0, 0.13] },
  look: (p, { from: d, view }) => {
    const [near, far] = [smooth(span(p, 0, 0.13)), smooth(span(p, 0.13, 0.38))];
    const open = smooth(span(p, 0.2, 1));
    return { clip: box(lerp(d.x, 0, near), lerp(d.y, 0, open), lerp(d.x + d.w, view.w, far), lerp(d.y + d.h, view.h, open)) };
  },
};

/** Between two posters on the same ground. An edge would be invisible, and look like words being rubbed out; so one empties and the other fills. */
export const melt: Cut = {
  top: 'next',
  words: { out: [0, 0.46], in: [0.54, 1], all: true },
  look: (p) => ({ clip: p < 0.5 ? 'nothing' : 'all' }),
};
