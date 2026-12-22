/**
 * When the valley is not answering, straight from me to the small print. Both
 * are on the same ground, so there is no edge to be seen, and nothing opens:
 * the heart divides, like a cell, into the four dials, and the footprints
 * round it walk over to be their ticks.
 */
import { DOWN, lateParts, printsOf, split } from './split';
import { circle, middle, reach, smooth, span, swell, type Cut } from './cut';

/** From here the heart is drawn over both posters. Its figure has gone by then. */
const LIFTED = 0.16;

export const meHow: Cut = {
  top: 'next',
  words: { out: [0, 0.14] },
  look: (p, { from, marks, view }) => {
    const heart = { ...middle(from), r: from.w / 2 };
    const round = printsOf(from.spots, heart);
    // With no reading there is no disc yet, only its outline: it fills up from the middle.
    const full = from.lines ? smooth(span(p, LIFTED, 0.34)) : 1;
    const fade = 1 - (from.lines ? span(p, 0.26, 0.36) : span(p, LIFTED, 0.27));
    return {
      // Empty ground over empty ground. It only clears away what is left of the rings.
      clip: p < LIFTED ? 'nothing' : circle(heart.x, heart.y, swell(heart.r, reach(heart.x, heart.y, view) + 2, span(p, LIFTED, 0.8))),
      parts: { ...lateParts(p), heart: { opacity: fade } },
      over: (x, c) => {
        if (p < LIFTED || p >= DOWN) return;
        split(x, { ...heart, r: heart.r * full, round }, marks, span(p, from.lines ? 0.32 : 0.24, DOWN - 0.02), c.to, c.from.text);
      },
    };
  },
};
