/**
 * The models to the workflows. One pipe goes on getting fatter, bends and all,
 * and shoves the others and their wheels out of the window, until it is the
 * page. It is the pipe that is the colour of the next page already: the cream
 * one at night and the black one by day. If there is no such pipe it is the
 * widest, and it changes colour on the way.
 */
import { PIPE_PAINTS } from '../pipes';
import { band } from './plain';
import { curve, polys, span, type Cut, type Mark, type Pt } from './cut';
import { far, swollen } from './fatter';

export const models: Cut = {
  top: 'next',
  at: [0.93, 0.5],
  words: { out: [0, 0.18] },
  look: (p, s) => {
    const paint = PIPE_PAINTS.find((c) => s.marks[c]?.lines);
    const pipe = paint && s.marks[paint];
    if (!pipe) return band('down').look(p, s);
    const corners = pipe.lines![0];
    const half = swollen(p, far(corners, bends(pipe), s.view));
    const shape = outline(pipe, half);
    const shoved = Math.max(0, half - pipe.w / 2);
    // One of another colour is a painted pipe before it is a page.
    const thin = paint === 'cream' || paint === 'ink' ? 0 : 1 - span(p, 0.12, 0.42);
    return {
      clip: p > 0.985 ? 'all' : half > 0 ? polys([shape]) : 'nothing',
      parts: { books: { transform: `translate(${Math.round(-shoved)}px, ${Math.round(-shoved)}px)` } },
      ...(thin > 0 && {
        over: (x, c) => {
          x.globalAlpha = thin;
          x.fillStyle = c.from[paint];
          x.beginPath();
          shape.forEach(([X, Y], i) => (i ? x.lineTo(X, Y) : x.moveTo(X, Y)));
          x.fill();
          x.globalAlpha = 1;
        },
      }),
    };
  },
};
const bends = (m: Mark): [number, number] => [(m.spots?.[0]?.w ?? 0) / 2, (m.spots?.[1]?.w ?? 0) / 2];

/** Down, round to the left, along, and down again to its wheel, `half` either side of its middle line. */
function outline(m: Mark, half: number): Pt[] {
  const [[x, top], [, y], [end], [, foot]] = m.lines![0];
  const [a, b] = bends(m);
  // What it has put on, it has put on at its ends too.
  const more = Math.max(0, half - m.w / 2);
  // The bends its neighbours lie against stay as round as they were, or there would be gaps between them.
  const own = Math.min(half, m.w / 2);
  const [out, tight, small] = [a + own, Math.max(0, a - own), Math.max(0, b - own)];
  // The far one is free to get rounder, as long as there is pipe left between the two.
  const free = Math.min(b + half, x - end - tight);
  // A fat pipe with a small wheel has hardly any pipe after its last bend.
  const base = Math.max(foot + more, y + half + small, y - half + free);
  return [
    [x - half, top - more],
    ...curve(x - half - tight, y - half - tight, tight, tight, 0, 0.25, 8),
    ...curve(end - half + free, y - half + free, free, free, 0.75, 0.5, 14),
    [end - half, base],
    [end + half, base],
    ...curve(end + half + small, y + half + small, small, small, 0.5, 0.75, 8),
    ...curve(x + half - out, y + half - out, out, out, 0.25, 0, 14),
    [x + half, top - more],
  ];
}
