/**
 * RELEASED, once for each release today, squashed to fit. Every letter is
 * stretched by itself, so a swell can go through the block and it moves like
 * something printed on elastic. The pointer pulls the nearest letters taller.
 */
import { faces } from './brush';
import type { Again, Ctx, Moment, Painting, Size } from './clock';
import { bump, clamp, easeOut, tally } from './maths';

export const LINES = 12;
/** How tall a capital is in Inter, in ems. */
const CAP = 0.727;
const TIGHT = 0.045;
/** Outlines need air between them, or one letter's line is lost behind the next. */
const LOOSE = -0.03;

/**
 * How tall each line is in one column of letters, 0..1 of the block. They
 * always add up to 1, whatever the swell is doing.
 */
export function heights(lines: number, column: number, t: number | null, pull: { line: number; column: number } | null): number[] {
  const n = Math.max(1, Math.min(LINES, Math.floor(lines) || 1));
  const w = Array.from({ length: n }, (_, i) => {
    const swell = t === null ? 0 : 0.5 * Math.sin(t * 0.95 - i * (n > 6 ? 0.75 : 1.15) + column * 0.38);
    const near = pull ? 1.9 * bump(i - pull.line, 0.8) * bump(column - pull.column, 1.7) : 0;
    return Math.max(0.3, 1 + swell + near);
  });
  // A line on its own has nobody to push against, so it is given some slack above.
  const slack = n > 1 || t === null ? 0 : 0.17 + 0.16 * Math.sin(t * 0.95 + column * 0.55);
  const all = w.reduce((s, v) => s + v, 0) * (1 + slack);
  return w.map((v) => v / all);
}

export const echo: Painting<number> = {
  paint(x: Ctx, size: Size, _lay: null, m: Moment, releases: number): Again {
    const { w, h } = size;
    const c = m.colours;
    const none = releases < 1;
    const word = none ? 'NOT YET' : 'RELEASED';
    const n = Math.max(1, tally(releases, LINES).marks);
    x.font = `800 100px ${faces(x).display}`;
    x.textAlign = 'left';
    x.textBaseline = 'alphabetic';
    const tight = none ? LOOSE : TIGHT;
    const letters = [...word].map((ch) => ({ ch, wide: x.measureText(ch)?.width ?? 66 }));
    const all = letters.reduce((s, l) => s + l.wide - tight * 100, 0) + tight * 100;
    // The rail runs down the right of the page, and has a man on it.
    const edge = m.small ? 6 : 12;
    const sx = (w - edge - clamp(w * 0.03 + 8, 28, 52)) / all;
    const gap = Math.min(m.small ? 6 : 11, (h / n) * 0.09);
    const pull = m.at && !m.still ? { line: (m.at.y / h) * n - 0.5, column: (m.at.x / w) * word.length - 0.5 } : null;
    let left = edge;
    letters.forEach((l, j) => {
      const tall = heights(n, j, m.still ? null : m.t, pull);
      // A single line hangs from the bottom, so its slack shows at the top.
      let top = h * (1 - tall.reduce((s, v) => s + v, 0));
      for (let i = 0; i < n; i++) {
        const full = tall[i] * h;
        const grown = m.still ? 1 : easeOut((m.age - i * Math.min(0.13, 0.9 / n) - j * 0.03) / 0.8);
        // The outline is outside the letter, and the O is a little taller than the rest.
        const room = none ? full * 0.055 : 0;
        const high = Math.max(0, full - (none ? room * 2 : gap)) * grown;
        if (high > 0.5) {
          x.save();
          x.translate(left, top + room + (1 - grown) * full * 0.5 + high);
          x.scale(sx, high / (CAP * 100));
          if (none) {
            // The letters of a variable face are made of shapes that overlap. Filling them again
            // with the ground leaves only the outside of the line, and round joins have no spikes.
            x.strokeStyle = c.text;
            x.lineJoin = 'round';
            x.lineWidth = 4.8;
            x.strokeText(l.ch, 0, 0);
            x.fillStyle = c.ground;
            x.fillText(l.ch, 0, 0);
          } else {
            x.fillStyle = i === n - 1 ? c.mark : c.text;
            x.fillText(l.ch, 0, 0);
          }
          x.restore();
        }
        top += full;
      }
      left += (l.wide - tight * 100) * sx;
    });
    return clamp(m.age) < 1 || pull ? true : 'calm';
  },
};
