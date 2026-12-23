/**
 * The crowd to the days. Somebody in the front row walks up to the glass until
 * their coat is all there is to see, and the coat is the next ground: an ink one
 * at night, and by day whoever is pale and waving because they are here now.
 */
import { SETS_OFF, someone } from '../crowd';
import { lerp, polys, smooth, span, type Cut, type Pt } from './cut';

/** From the top of the head to where the shoulders stop being round, in widths of the coat. */
const SHOULDERS = 1.13;
/** The walk, in steps. */
const STEPS = 6;

export const crowd: Cut = {
  top: 'next',
  words: { in: [0.8, 0.96] },
  look: (p, { from, view }) => {
    // The pages they read go with the words that say what they are.
    const parts = { sheets: { opacity: 1 - span(p, 0, 0.2) } };
    // Until then they are still in the drawing, which has them stand still and come to the front.
    if (p < SETS_OFF) return { clip: 'nothing', parts };
    // With no drawing to go by, somebody no bigger than would be standing in a crowd.
    const [wide, x0] = [from.lines ? from.w : Math.min(from.w || 60, view.w * 0.2), from.x + from.w / 2];
    const lines = from.lines ?? someone(x0, from.y, wide, view.h * 2);
    // Wide enough for the window, and big enough on a phone to have come nearer and not only up.
    const all = Math.max(view.w * 1.06, view.h * 1.1, wide * 1.2);
    const t = span(p, SETS_OFF, 0.94) ** 1.15;
    const step = Math.PI * STEPS * t;
    const size = lerp(wide, all, t);
    const k = size / wide;
    const X = lerp(x0, view.w / 2, t) + Math.sin(step) * size * 0.022 * (1 - t);
    const Y = lerp(from.y, -SHOULDERS * all - 4, t) - Math.abs(Math.sin(step)) * size * 0.018 * (1 - t);
    // The last line is an arm if there is a shoulder for it to turn about.
    const joint = from.spots?.[0];
    const turn = joint ? Math.sin(step * 1.5) * 0.2 : 0;
    const [c, s] = [Math.cos(turn), Math.sin(turn)];
    const shapes = lines.map((l, i) =>
      l.map(([x, y]): Pt => {
        if (joint && i === lines.length - 1) {
          const [dx, dy] = [x - joint.x, y - joint.y];
          [x, y] = [joint.x + dx * c - dy * s, joint.y + dx * s + dy * c];
        }
        return [X + (x - x0) * k, Y + (y - from.y) * k];
      }),
    );
    return {
      clip: polys(shapes),
      parts,
      // Everybody in the crowd has an edge the colour of the ground, or they would all be one coat.
      over: (x, colours) => {
        const path = () => {
          x.beginPath();
          for (const l of shapes) {
            l.forEach(([a, b], i) => (i ? x.lineTo(a, b) : x.moveTo(a, b)));
            x.closePath();
          }
        };
        path();
        x.lineJoin = 'round';
        x.lineWidth = lerp(3, 26, smooth(t));
        x.strokeStyle = colours.from.ground;
        x.stroke();
        x.globalCompositeOperation = 'destination-out';
        path();
        x.fill();
        x.globalCompositeOperation = 'source-over';
      },
    };
  },
};
