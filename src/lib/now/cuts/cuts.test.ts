import { describe, expect, it, vi } from 'vitest';
import { cutFor, PLAIN } from './choose';
import { CUTS } from './index';
import { clipPath, polys, WORDS, wordsAt, type Box, type Cut, type Pt, type Scene, type Shape } from './cut';
import { dash, melt } from './plain';
import { flown, opened, slatsFor } from './slashes';
import { LENGTH } from './tracks';

const VIEWS = [{ w: 1366, h: 720 }, { w: 390, h: 796 }, { w: 1920, h: 1032 }, { w: 844, h: 480 }];
const inPoly = (pts: readonly Pt[], x: number, y: number) =>
  pts.reduce((inside, [ax, ay], i) => {
    const [bx, by] = pts[(i + 1) % pts.length];
    return ay > y !== by > y && x < ((bx - ax) * (y - ay)) / (by - ay) + ax ? !inside : inside;
  }, false);
const seen = (s: Shape, x: number, y: number): boolean => {
  if (typeof s === 'string') return s === 'all';
  if ('r' in s) return Math.hypot(x - s.x, y - s.y) <= s.r;
  const n = s.polys.filter((p) => inPoly(p, x, y)).length;
  return s.odd ? n % 2 === 1 : n > 0;
};
// Every cut, at every size, a point at a time: a lot of sums for a busy machine.
vi.setConfig({ testTimeout: 90_000 });

/** How much of the view shows the next poster, 0 to 1. */
function open(cut: Cut, p: number, scene: Scene): number {
  const { clip } = cut.look(p, scene);
  let n = 0;
  for (let i = 0; i < 400; i++) if (seen(clip, (((i % 20) + 0.5) / 20) * scene.view.w, ((Math.floor(i / 20) + 0.5) / 20) * scene.view.h)) n++;
  return cut.top === 'next' ? n / 400 : 1 - n / 400;
}
function scenes(cut: Cut): Scene[] {
  return VIEWS.flatMap((view) => {
    const boxes: Box[] = [{ x: view.w * 0.3, y: view.h * 0.1, w: 300, h: 300 }, { x: -40, y: view.h - 60, w: 52, h: 52 }];
    if (cut.at) boxes.push({ x: view.w * cut.at[0], y: view.h * cut.at[1], w: 0, h: 0 });
    return boxes.flatMap((from) => [null, { x: view.w / 2 - 150, y: 200, w: 300, h: 300 }].map((to) => ({ view, small: view.w <= 820, dark: true, from, to, marks: {} })));
  });
}

const drawn = [...Object.entries(CUTS), ['one not in the list', PLAIN] as const, ['a quiet poster', dash] as const].filter(([, cut]) => cut !== melt);
describe.each(drawn)('the cut out of %s', (_id, cut) => {
  it('begins with the poster being left and ends with the next one', () => {
    for (const s of scenes(cut)) {
      // It may start at the size of the thing itself, which it covers in its own colour.
      const thing = (s.from.w * s.from.h) / (s.view.w * s.view.h);
      expect(open(cut, 0.003, s)).toBeLessThan(0.05 + thing);
      expect(open(cut, 0.997, s)).toBeGreaterThan(0.985);
    }
  });
  it('only ever opens as the page goes down, a little at a time', () => {
    for (const s of scenes(cut)) {
      const steps = Array.from({ length: 26 }, (_, i) => open(cut, 0.003 + (i / 25) * 0.994, s));
      steps.slice(1).forEach((v, i) => expect(v).toBeGreaterThanOrEqual(steps[i] - 0.004));
    }
  });
  it('gets going soon, and never takes much of the window in one notch of a wheel', () => {
    for (const s of scenes(cut)) {
      const notch = 100 / (LENGTH * (cut.length ?? 1) * 720);
      expect(open(cut, 0.3, s)).toBeGreaterThan(0.02);
      for (let p = 0.003; p + notch < 1; p += 0.05) expect(open(cut, p + notch, s) - open(cut, p, s)).toBeLessThan(0.36);
    }
  });
  it('is the same for the same place, and never a broken number', () => {
    for (const s of scenes(cut)) for (const p of [0.001, 0.1, 0.35, 0.5, 0.9, 0.999]) {
      const look = cut.look(p, s);
      // A new function each time, so not the same one.
      expect(cut.look(p, s)).toEqual({ ...look, ...(look.over && { over: expect.any(Function) }) });
      expect(JSON.stringify(look) + clipPath(look.clip, 30)).not.toMatch(/NaN|null|Infinity|undefined/);
      expect(clipPath(look.clip).length).toBeLessThan(40_000);
    }
  });
});

describe('choosing a cut', () => {
  const [ink, cream] = [{ id: 'calls', ground: 'ink' }, { id: 'cloth', ground: 'cream' }];
  it('goes by the poster that is left, unless the pair is listed', () => {
    expect(cutFor(ink, cream, CUTS)).toBe(CUTS.calls);
    expect(cutFor({ id: 'me', ground: 'ink' }, { id: 'valley', ground: 'olive' }, CUTS)).toBe(CUTS.me);
    expect(cutFor({ id: 'me', ground: 'ink' }, { id: 'how', ground: 'ink' }, CUTS)).toBe(CUTS['me>how']);
  });
  it('has one for a poster it has never heard of', () => {
    expect(cutFor({ id: 'x', ground: 'ink' }, cream, CUTS)).toBe(PLAIN);
    expect(cutFor({ id: 'x', ground: 'ink' }, ink, CUTS)).toBe(melt);
  });
  it('draws the dash out of a quiet one, or if that would not be seen, empties it', () => {
    expect(cutFor({ ...ink, quiet: true }, cream, CUTS)).toBe(dash);
    expect(cutFor({ ...ink, quiet: true }, { id: 'y', ground: 'ink' }, CUTS)).toBe(melt);
    expect(melt.look(0.4, scenes(melt)[0]).clip).toBe('nothing');
    expect(wordsAt(0.5, melt.words)).toEqual({ out: 0, in: 0 });
  });
  it('takes each one between 1.2 and 1.5 windows', () => {
    for (const c of Object.values(CUTS)) {
      expect((c.length ?? 1) * LENGTH).toBeGreaterThanOrEqual(1.2);
      expect((c.length ?? 1) * LENGTH).toBeLessThanOrEqual(1.5);
    }
  });
});

describe('words', () => {
  it('are whole at both ends, and never on both posters at once', () => {
    for (const w of [undefined, WORDS, ...Object.values(CUTS).map((c) => c.words)]) {
      expect(wordsAt(0, w)).toEqual({ out: 1, in: 0 });
      expect(wordsAt(1, w)).toEqual({ out: 0, in: 1 });
      for (let p = 0; p <= 1; p += 0.01) expect(Math.min(wordsAt(p, w).out, wordsAt(p, w).in)).toBe(0);
    }
  });
});

describe('a shape as CSS', () => {
  it('is moved down for a poster whose top is above the view', () => {
    expect(clipPath({ x: 10, y: 20, r: 5 }, 100)).toBe('circle(5px at 10px 120px)');
    expect(clipPath(polys([[[0, 0], [9, 0], [9, 9]]]), 1)).toBe('polygon(0px 1px, 9px 1px, 9px 10px)');
    expect(clipPath(polys([[[0, 0], [9, 0], [9, 9]], [[1, 1], [2, 1], [2, 2]]], true))).toBe('path(evenodd, "M0 0L9 0L9 9ZM1 1L2 1L2 2Z")');
    expect([clipPath('all'), clipPath('nothing')]).toEqual(['none', 'inset(50%)']);
  });
});

describe('the slats', () => {
  it('cover the view, and each opens after its marks have landed', () => {
    for (const v of VIEWS) {
      const s = slatsFor(v);
      expect(s.all.length).toBeGreaterThan(20);
      expect(s.all.length).toBeLessThan(220);
      for (const { late } of s.all) {
        expect(opened(1, late)).toBe(1);
        expect(flown(1, late)).toBe(1);
        for (let p = 0; p <= 1; p += 0.05) if (opened(p, late) > 0.05) expect(flown(p, late)).toBeGreaterThan(0.95);
      }
    }
  });
});
