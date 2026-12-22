/**
 * Me to the valley. My poster closes on the heart, which is then a plain orange
 * disc. It goes over the hills to where their sun is, and is it: my footprints
 * fan out into its rays as it goes, and it goes down behind the back hill.
 */
import { hillDown, RAY_FROM, rayWide, SUN_UP } from '../valley';
import { mix } from '../brush';
import { circle, lerp, middle, reach, smooth, span, swell, type Cut, type Pt } from './cut';
import { between, printsOf, stand, type Spoke } from './split';

/** My poster is down to the heart by now. */
const CLOSED = 0.52;

export const me: Cut = {
  top: 'this',
  words: { out: [0, 0.1] },
  look: (p, { from, to, view, small }) => {
    const heart = middle(from);
    const r = from.w / 2;
    const sun = to ? { ...middle(to), r: to.w / 2 } : { ...heart, y: view.h + r * 2, r };
    const go = smooth(span(p, CLOSED - 0.02, SUN_UP));
    const at = { x: lerp(heart.x, sun.x, go), y: lerp(heart.y, sun.y, go), r: lerp(r, sun.r, go) };
    const tips = to?.spots ?? [];
    return {
      clip: circle(heart.x, heart.y, p < CLOSED ? swell(r * 0.9, reach(heart.x, heart.y, view) + 2, 1 - span(p, 0.03, CLOSED)) : 0),
      // From here on it is drawn over both posters, footprints and all.
      parts: { heart: { opacity: 1 - (from.lines ? span(p, 0.26, 0.36) : span(p, 0.12, 0.2)) } },
      over: (x, c) => {
        const there = span(p, 0.05, 0.12);
        if (!there) return;
        x.save();
        // Only what is above the hills, so that it goes down behind them. They close over it once it has left my poster.
        const under = 320 * (1 - smooth(span(p, CLOSED - 0.02, 0.74)));
        if (to?.lines?.length && p > CLOSED - 0.02) {
          x.beginPath();
          x.moveTo(0, -10);
          for (const [X, Y] of ridgeOf(to.lines, p)) x.lineTo(X, Y + under);
          x.lineTo(view.w, -10);
          x.clip();
        }
        const prints = printsOf(from.spots, heart);
        const wide = rayWide(tips.length, sun.r, small);
        const turn = smooth(span(p, 0.18, SUN_UP - 0.04));
        x.strokeStyle = mix(c.from.text, c.to.mark, span(p, 0.26, 0.5));
        x.globalAlpha = there;
        stand(x, at, tips.map((tip, i): Spoke => {
          const far = Math.hypot(tip.x - sun.x, tip.y - sun.y) / sun.r;
          const ray = { a: (i / tips.length) * Math.PI * 2 - Math.PI / 2, out: (at.r * (RAY_FROM + far)) / 2, lean: 0, long: at.r * (far - RAY_FROM), wide };
          // Its footprint: the one at the same part of the way round what there are of them. With none, it grows out of the disc.
          const was = prints[Math.floor((i / tips.length) * prints.length)];
          return was ? between(was, ray, turn) : { ...ray, long: ray.long * turn };
        }));
        // No recent heart rate: only an outline, until it has filled up from the middle.
        x.fillStyle = mix(c.from.orange, c.to.mark, go);
        x.beginPath();
        x.arc(at.x, at.y, at.r * (from.lines ? smooth(span(p, 0.08, 0.32)) : 1), 0, 7);
        x.fill();
        x.restore();
      },
    };
  },
};

/** The top of all the hills together, as far up as they have come. */
const ridgeOf = (lines: readonly (readonly Pt[])[], p: number): Pt[] => lines[0].map(([X], i) => [X, Math.min(...lines.map((l, k) => l[i][1] + hillDown(p, k)))]);
