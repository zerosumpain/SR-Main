/**
 * The valley to the small print. The sun goes down and the lanterns go up (the
 * painting does that), and the hills go on rising, each a darker dusk than the
 * one behind it, until the front one is the ground of the next poster. By day
 * that ground is pale, so it is mist coming up: a hill loses its shadow first
 * and pales by way of green. The huts go up with their hills, put out their
 * lights and go under, one at a time. As the last of them goes the sun comes
 * round again from underneath, and comes apart into the dials.
 */
import { mix } from '../brush';
import type { Palette } from '../palette';
import { noise } from '../maths';
import { deepOf, home, RAY_FROM } from '../valley';
import { clamp, lerp, middle, polys, smooth, span, type Cut, type Pt } from './cut';
import { DOWN, lateParts, split, type Spoke } from './split';

/** Rays enough to be ticks. */
const RAYS = 60;
/** The hills are drawn over both posters from here. They are the same hills, so nothing is seen of it but the two walkers going in. */
const DUSK = 0.05;
/** The first hut goes under at the one, and the last has gone by the other. */
const IN = { from: 0.08, to: 0.36, each: 0.1 } as const;
/** The sun shows again from here, and is up. */
const SUN = [0.25, 0.6] as const;

export const valley: Cut = {
  top: 'next',
  at: [0.5, 0.75],
  // The hills lie over the next poster until the dials are down.
  words: { out: [0, 0.14], in: [DOWN, 0.97] },
  look: (p, { from, marks, view, dark }) => {
    const { w, h } = view;
    const all = from.lines?.length ? from.lines : [[[0, from.y + from.h], [w, from.y + from.h]] as Pt[]];
    const n = all.length;
    /** How near the front a hill is, 0 to 1. */
    const near = (k: number) => (n < 2 ? 1 : k / (n - 1));
    // From the back one to the front one.
    const hills = all.map((l, k) => {
      const lowest = Math.max(...l.map(([, y]) => y));
      const up = (lowest + 40) * span(p, DUSK, 0.63 + 0.21 * near(k)) ** 1.25;
      return { up, line: l.map(([X, Y]): Pt => [X, Y - up]) };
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
        x.globalAlpha = span(p, 0.01, DUSK);
        hills.forEach(({ line, up }, k) => {
          // Dusk comes to the front one first.
          const dusk = span(p, 0.06, 0.6 - 0.22 * near(k)) * (0.55 + 0.45 * near(k));
          const deep = deepOf(k, n);
          (from.on?.[k] ?? []).forEach((hut, i) => {
            const id = k * 100 + i;
            const starts = lerp(IN.from, IN.to - IN.each, noise(id, 17));
            const gone = smooth(span(p, starts, starts + IN.each));
            if (gone < 1) home(x, hut.x, hut.y - up + gone * 32 * hut.w, hut.w, id, null, deep, c.from, p < starts);
          });
          x.fillStyle = dark ? mix(mix(c.from.olive, c.from.ink, deep * (1 - smooth(dusk))), c.to.ground, smooth(dusk)) : misty(c, deep, dusk);
          // Only down to where the one in front of it hides it.
          const foot = k < n - 1 ? Math.max(...hills[k + 1].line.map(([, Y]) => Y)) + 2 : h;
          x.beginPath();
          x.moveTo(0, foot);
          for (const [X, Y] of line) x.lineTo(X, Y);
          x.lineTo(w, foot);
          x.fill();
        });
        x.globalAlpha = 1;
        if (p < SUN[0]) return;
        // Up again, and it is in pieces before it has stopped.
        const y = lerp(h + sun.r * 1.45, h * 0.5, smooth(span(p, ...SUN)));
        const round = Array.from({ length: RAYS }, (_, i): Spoke => {
          return { a: (i / RAYS) * Math.PI * 2 - Math.PI / 2, out: sun.r * (RAY_FROM + 0.16), lean: 0, long: sun.r * 0.3, wide: 4 };
        });
        split(x, { ...sun, y, round }, marks, span(p, 0.5, DOWN - 0.02), c.to, c.from.mark);
      },
    };
  },
};

/** From its own dark green to olive, to the pale green of the lit side of a leaf, to the page. Straight there would be by way of brown. */
function misty(c: { from: Palette; to: Palette }, deep: number, t: number): string {
  if (t < 0.4) return mix(mix(c.from.olive, c.from.ink, deep), c.from.leaf, smooth(t / 0.4));
  return mix(c.from.leaf, c.to.ground, smooth((t - 0.4) / 0.6));
}
