/**
 * The valley to the small print. The sun goes down (the painting does that),
 * and the hills go on rising, each a darker dusk than the one behind it, until
 * the front one is the ground of the next poster. By day that ground is pale,
 * so it is mist coming up. Then the sun comes round again from underneath, and
 * comes apart into the dials.
 */
import { mix } from '../brush';
import { deepOf, RAY_FROM } from '../valley';
import { clamp, lerp, middle, polys, smooth, span, type Cut, type Pt } from './cut';
import { DOWN, lateParts, split, type Spoke } from './split';

/** The most hills that rise by themselves. More than this is only stripes. */
const BANDS = 4;
/** Rays enough to be ticks. */
const RAYS = 60;
/** The hills are drawn over both posters from here, without their huts: everybody has gone in. */
const DUSK = 0.14;

export const valley: Cut = {
  top: 'next',
  at: [0.5, 0.75],
  // The hills lie over the next poster until the dials are down.
  words: { out: [0, 0.14], in: [DOWN, 0.97] },
  look: (p, { from, marks, view }) => {
    const { w, h } = view;
    const all = from.lines?.length ? from.lines : [[[0, from.y + from.h], [w, from.y + from.h]] as Pt[]];
    const n = Math.min(BANDS, all.length);
    // From the back one to the front one, which is always the last.
    const hills = Array.from({ length: n }, (_, i) => {
      const k = n < 2 ? all.length - 1 : Math.round((i / (n - 1)) * (all.length - 1));
      const lead = (n - 1 - i) * 0.07;
      const lowest = Math.max(...all[k].map(([, y]) => y));
      const up = (lowest + 40) * span(p, 0.06, 0.84 - lead) ** 1.25;
      return { k, line: all[k].map(([X, Y]): Pt => [X, Y - up]) };
    });
    const front = hills[n - 1].line;
    // The next poster comes up behind the front hill, which is its colour by the time it is wanted.
    const edge = Math.max(lerp(h + 2, -10, span(p, DUSK, DOWN)), Math.max(...front.map(([, y]) => y)));
    const sun = { x: clamp(middle(from).x, 0, w), r: Math.max(20, from.w / 2) };
    return {
      clip: p >= DOWN ? 'all' : p > DUSK && edge < h ? polys([[[0, edge], [w, edge], [w, h + 2], [0, h + 2]]]) : 'nothing',
      parts: lateParts(p, DOWN),
      over: (x, c) => {
        if (p >= DOWN) return;
        x.globalAlpha = span(p, 0.02, DUSK);
        hills.forEach(({ k, line }, i) => {
          // Dusk comes to the front one first.
          const dusk = smooth(span(p, 0.08, 0.36 + (n - 1 - i) * 0.12)) * (n < 2 ? 1 : 0.55 + (0.45 * i) / (n - 1));
          x.fillStyle = mix(mix(c.from.olive, c.from.ink, deepOf(k, all.length) * (1 - dusk)), c.to.ground, dusk);
          // Only down to where the one in front of it hides it.
          const foot = i < n - 1 ? Math.max(...hills[i + 1].line.map(([, Y]) => Y)) + 2 : h;
          x.beginPath();
          x.moveTo(0, foot);
          for (const [X, Y] of line) x.lineTo(X, Y);
          x.lineTo(w, foot);
          x.fill();
        });
        x.globalAlpha = 1;
        if (p < 0.34) return;
        // Up again, and it is in pieces before it has stopped.
        const y = lerp(h + sun.r * 1.8, h * 0.5, smooth(span(p, 0.34, 0.7)));
        const round = Array.from({ length: RAYS }, (_, i): Spoke => {
          return { a: (i / RAYS) * Math.PI * 2 - Math.PI / 2, out: sun.r * (RAY_FROM + 0.16), lean: 0, long: sun.r * 0.3, wide: 4 };
        });
        split(x, { ...sun, y, round }, marks, span(p, 0.52, DOWN - 0.02), c.to, c.from.mark);
      },
    };
  },
};
