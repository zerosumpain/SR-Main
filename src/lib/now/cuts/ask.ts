/**
 * The question and the answer to the agents. The black dot under the ! opens.
 * At night it is a hole already, the black of the next page. By day the next
 * page is cream, so the dot opens in the middle, like an eye, until it is only a
 * ring. The spiral starts as a speck in the dot and swims out to its place.
 */
import { circle, lerp, middle, put, reach, smooth, span, swell, zoom, type Cut } from './cut';

/** By now a dot that was in the middle of a hop has come down ($lib/now/ask). */
const DOWN = 0.04;
/** The next poster's label is in the corner it gets to last, so that is done in good time. */
const OPEN = 0.9;

export const ask: Cut = {
  top: 'next',
  at: [0.665, 0.95],
  look: (p, { from, to, marks, view, dark }) => {
    // Either half may have nothing to say today. The other one has a dot too.
    const dot = marks.answers ?? marks.asks ?? from;
    const { x, y } = middle(dot);
    const own = Math.min(dot.w, dot.h) / 2;
    const all = reach(x, y, view) + 2;
    // From nothing, so that a dot caught in the middle of a hop has time to land.
    const r = dark ? swell(own, all, span(p, 0, OPEN)) * smooth(span(p, 0, DOWN)) : swell(0, all, span(p, DOWN, OPEN));
    // By day, what is left of the dot is a ring round the opening. It wears thin.
    const ring = Math.max(own * (1 + span(p, DOWN, 0.12) * 0.5), r + own * lerp(1.15, 0.3, span(p, 0.2, OPEN)));
    const home = to && middle(to);
    const size = to ? Math.min(to.w, to.h) / 2 : 0;
    const k = size && Math.min(zoom(0.12, 1, smooth(span(p, 0, 0.75))), Math.max(0.01, (r * 0.8) / size));
    // It stays in the opening on its way, until there is hardly an edge left to get to.
    const far = home ? Math.hypot(home.x - x, home.y - y) : 0;
    const should = far * smooth(span(p, 0.12, 0.84));
    const go = far && lerp(Math.min(should, Math.max(0, r * 0.94 - k * size)), should, smooth(span(p, 0.5, 0.8))) / far;
    return {
      clip: circle(x, y, r),
      ...(home && size > 0 && {
        parts: { spiral: { transform: put(lerp(x, home.x, go), lerp(y, home.y, go), home, k) } },
      }),
      ...(!dark && p > DOWN && {
        over: (c, { from: old }) => {
          c.fillStyle = old.ink;
          c.beginPath();
          c.arc(x, y, ring, 0, Math.PI * 2);
          c.closePath();
          c.moveTo(x + r, y);
          c.arc(x, y, r, 0, Math.PI * 2);
          c.fill('evenodd');
        },
      }),
    };
  },
};
