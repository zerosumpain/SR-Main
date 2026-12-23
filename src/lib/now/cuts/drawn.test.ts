import { describe, expect, it } from 'vitest';
import { laneFor, layPipes, pipework, PIPE_PAINTS } from '../pipes';
import { label, sourceDots } from '../record';
import { clipPath, polys, type Pt, type Scene } from './cut';
import { fatten, outline } from './fatter';
import { models } from './models';
import { tilesOf } from './news';

/** To a tenth of a pixel, as it is written into the page. */
const crosses = (exact: readonly Pt[]): boolean => {
  const l = exact.map(([x, y]) => [Math.round(x * 10) / 10, Math.round(y * 10) / 10] as const);
  const side = (a: Pt, b: Pt, c: Pt) => {
    const v = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
    return Math.abs(v) < 1e-6 ? 0 : Math.sign(v);
  };
  for (let i = 0; i < l.length; i++)
    for (let j = i + 2; j < l.length; j++) {
      const [a, b, c, d] = [l[i], l[i + 1] ?? l[0], l[j], l[(j + 1) % l.length]];
      if (side(a, b, c) * side(a, b, d) < 0 && side(c, d, a) * side(c, d, b) < 0) return true;
    }
  return false;
};

const within = (l: readonly Pt[], x: number, y: number): boolean =>
  l.reduce((is, [ax, ay], i) => {
    const [bx, by] = l[(i + 1) % l.length];
    return ay > y !== by > y && x < ((bx - ax) * (y - ay)) / (by - ay) + ax ? !is : is;
  }, false);

describe('the pipe that turns into the page', () => {
  it('is the one that is the colour of the page, if there is one', () => {
    expect([5, 2, 1].map((n) => PIPE_PAINTS[laneFor(n, true)])).toEqual(['cream', 'cream', 'orange']);
    expect([5, 4, 1].map((n) => PIPE_PAINTS[laneFor(n, false)])).toEqual(['ink', 'orange', 'orange']);
  });
  it('gets fatter without tying itself in a knot, and covers the view', () => {
    for (const [view, small] of [[{ w: 1366, h: 720 }, false], [{ w: 1920, h: 1032 }, false], [{ w: 390, h: 796 }, true]] as const)
      for (const shares of [[1], [0.7, 0.3], [0.38, 0.25, 0.13, 0.12, 0.12], [0.96, 0.01, 0.01, 0.01, 0.01]])
        for (const lane of shares.keys()) {
          const data = { shares, calls: 1993, lane };
          const pipe = pipework.mark!(view, layPipes(view, data, small), data, { small, dark: true });
          const scene: Scene = { view, small, dark: true, from: pipe, to: null, marks: { [PIPE_PAINTS[lane]]: pipe } };
          for (let p = 0.02; p < 0.985; p += 0.04) {
            const { clip } = models.look(p, scene);
            if (typeof clip === 'string' || !('polys' in clip)) throw new Error('not a pipe');
            expect(crosses(clip.polys[0]), `${view.w} ${shares.length} ${lane} ${p}`).toBe(false);
            expect(clipPath(polys(clip.polys))).not.toMatch(/NaN|Infinity/);
          }
          // How much of the window it covers: ever more, never a third of it in one notch of a wheel, and all of it at the end.
          const covered = (p: number): number => {
            const l = outline(fatten(pipe, view, p));
            let n = 0;
            for (let i = 0; i < 400; i++) if (within(l, (((i % 20) + 0.5) / 20) * view.w, ((Math.floor(i / 20) + 0.5) / 20) * view.h)) n++;
            return n / 400;
          };
          const steps = Array.from({ length: 15 }, (_, i) => covered(0.02 + i * 0.069));
          steps.slice(1).forEach((v, i) => {
            expect(v, `${view.w} ${shares.length} ${lane} ${i}`).toBeGreaterThanOrEqual(steps[i] - 0.03);
            expect(v - steps[i]).toBeLessThan(0.34);
          });
          expect(covered(0.98)).toBe(1);
        }
  });
});

describe('the holes in the label', () => {
  it('are one a source, and cut the board up between them', () => {
    const board = { x: 40, y: 180, w: 1280, h: 700 };
    for (const n of [0, 1, 2, 13, 48]) {
      const holes = label.mark!({ w: 300, h: 300 }, label.lay!({ w: 300, h: 300 }, n, null, { small: false, colours: {} as never }), n, { small: false, dark: true }).spots!;
      expect(holes).toHaveLength(sourceDots(n).dots.length);
      const tiles = tilesOf(board, holes.length, { w: 1366, h: 720 }, 1200);
      expect(tiles).toHaveLength(holes.length);
      // As much of it as can be seen.
      if (n) expect(tiles.reduce((s, t) => s + t.w * t.h, 0)).toBeCloseTo(1280 * 540);
    }
  });
});
