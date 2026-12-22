/**
 * The strip of print to today's releases. The orange strip stops drifting, its
 * print runs down off the end, and it widens along its own two edges until it is
 * the page. Its torn foot drops and lets out the punched tape. What the next
 * poster has printed across it is on the strip already, and stretches with it.
 */
import { printHeld, SETTLED, SLOT, teethOf } from '../sea';
import { lerp, polys, smooth, span, type Cut, type Mark, type Pt } from './cut';

export const lines: Cut = {
  top: 'next',
  at: [0.585, 0.5],
  look: (p, s) => {
    const { view, small, marks } = s;
    const strip = marks.strip ?? s.from;
    if (p <= SETTLED) return { clip: 'nothing' };
    const wide = span(p, SETTLED, 0.95) ** 1.08;
    // Down out of the window; or, if it ended further up, down into it first.
    const end = strip.y + strip.h;
    const foot = lerp(end, Math.max(end, view.h) + 24, smooth(span(p, SETTLED, 0.8)));
    const [left, right] = [edgeOf(strip, 0), edgeOf(strip, 1)];
    // The waves are still there when it goes out of the window.
    const at = (y: number): [number, number] => [lerp(left(y), left(y) - Math.max(strip.x, 0) - 40, wide), lerp(right(y), right(y) + Math.max(view.w - strip.x - strip.w, 0) + 40, wide)];
    // Up out of it as well, if the printer it hangs from is still in the window.
    const head = lerp(Math.max(-4, strip.y), -4, smooth(span(p, SETTLED, 0.5)));
    const rows = Array.from({ length: 19 }, (_, i) => lerp(head, foot, i / 18));
    const [a, b] = at(foot);
    const teeth = teethOf(small);
    const torn = Array.from({ length: teeth + 1 }, (_, i): Pt => [lerp(a, b, i / teeth), foot + (i % 2 ? 15 : 2)]);
    const shape: Pt[] = [...rows.map((y): Pt => [at(y)[0], y]), ...torn, ...rows.map((y): Pt => [at(y)[1], y]).reverse()];
    // The width of what can be seen of it.
    const [l, r] = at(view.h * 0.3);
    const [L, R] = [Math.max(0, l), Math.min(view.w, r)];
    const gone = span(p, SETTLED, 0.36) ** 1.5;
    return {
      clip: p > 0.985 ? 'all' : polys([shape]),
      parts: { echo: { transform: `translate(${((L + R - view.w) / 2).toFixed(1)}px, 0) scale(${((R - L) / view.w).toFixed(4)}, 1)`, opacity: span(p, 0.3, 0.46) } },
      ...(gone < 1 && strip.lines && { over: (c, { from }) => {
        c.save();
        c.beginPath();
        shape.forEach(([X, Y], i) => (i ? c.lineTo(X, Y) : c.moveTo(X, Y)));
        c.clip();
        // From the sea's own lengths to the view's: the strip's box begins at the slot of its printer.
        const up = -seaTop(strip, small);
        c.translate(0, gone * (view.h + 80) - up);
        printHeld(c, from, { w: view.w, from: Math.max(up, up + strip.y), to: up + view.h, end: up + end, small });
        c.restore();
      } }),
    };
  },
};
/** Where the sea's own nought is in the view. */
const seaTop = (strip: Mark, small: boolean): number => strip.y - SLOT[small ? 'small' : 'wide'];

/** Where one of its edges is at a height in the view, from the points it came with. */
export function edgeOf(strip: Mark, side: 0 | 1): (y: number) => number {
  const l = strip.lines?.[side];
  if (!l || l.length < 2) return () => strip.x + side * strip.w;
  const [from, to] = [l[0][1], l[l.length - 1][1]];
  return (y) => {
    const k = span(y, from, to) * (l.length - 1);
    const i = Math.min(l.length - 2, Math.floor(k));
    return lerp(l[i][0], l[i + 1][0], k - i);
  };
}
