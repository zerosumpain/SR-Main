/**
 * The models to the workflows. One pipe goes on getting fatter, wheel and all,
 * and takes the works with it: the lanes outside its bend up and away, the ones
 * inside down and out. What is left of the petrol is always what lies round
 * that bend, and the last of it goes by the corner. It is the pipe that is the
 * colour of the next page already: the cream one at night and the black one by
 * day. If there is no such pipe it is the widest, and it changes colour on the
 * way. Once it is wide enough the week's threads come down it, and the cloth is
 * made of them.
 */
import { PIPE_PAINTS } from '../pipes';
import { noise } from '../maths';
import { band } from './plain';
import { middle, polys, smooth, span, type Cut } from './cut';
import { fatten, inside, outline } from './fatter';

/** When the words have gone, so that the books may leave without knocking into them. */
const QUIET = 0.17;
/** When the threads set off, when they are all down, and when the last of them is in the cloth. */
const DOWN = [0.27, 0.6] as const;
const IN = [0.64, 0.87] as const;

export const models: Cut = {
  top: 'next',
  at: [0.93, 0.5],
  words: { out: [0, 0.15], in: [0.83, 0.98] },
  look: (p, s) => {
    const paint = PIPE_PAINTS.find((c) => s.marks[c]?.lines);
    const pipe = paint && s.marks[paint];
    if (!pipe) return band('down').look(p, s);
    const f = fatten(pipe, s.view, p);
    const was = fatten(pipe, s.view, Math.min(p, QUIET));
    const drawing = pipe.spots?.[2];
    // Not before the pipe is wide enough to have all of it inside.
    const weave = s.small ? span(p, 0.5, 0.6) : span(p, 0.44, 0.56);
    return {
      clip: p > 0.985 ? 'all' : polys([outline(f)]),
      parts: {
        books: { transform: `translate(${Math.round(f.by[0] - was.by[0])}px, ${Math.round(f.by[1] - was.by[1])}px)` },
        weave: { opacity: weave },
      },
      plain: !weave,
      // The rest of the works, which the painting itself keeps off this pipe.
      ...(drawing && { lift: { ...middle(drawing), k: 1, of: paint } }),
      ...(p > DOWN[0] && p < IN[1] && {
        over: (x, c) => {
          const n = s.small ? 11 : 22;
          x.save();
          x.beginPath();
          // As far as the rail they hang from.
          x.rect(0, 0, s.view.w, s.to ? s.to.y : s.view.h);
          x.clip();
          x.strokeStyle = c.to.mark2;
          x.lineWidth = s.small ? 3 : 4;
          for (let i = 0; i < n; i++) {
            const line = inside(f, (i + 0.5) / n, Math.max(f.top, -20));
            // They come as they like, and go in nearly together: a few left behind would only be hairs on the page.
            const [head, tail] = ([[DOWN, 0.35], [IN, 0.1]] as const).map(([[a, b], most]) => {
              const late = noise(i, 12) * most;
              return smooth((span(p, a, b) - late) / (1 - late)) * line.long;
            });
            if (head <= tail) continue;
            x.setLineDash([head - tail, line.long * 2]);
            x.lineDashOffset = -tail;
            x.beginPath();
            line.pts.forEach(([X, Y], k) => (k ? x.lineTo(X, Y) : x.moveTo(X, Y)));
            x.stroke();
          }
          x.restore();
        },
      }),
    };
  },
};
