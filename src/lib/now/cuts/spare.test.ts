import { describe, expect, it } from 'vitest';
import type { Shown } from '../clock';
import { flaps, type FlapData } from '../flaps';
import { sourceDots } from '../record';
import { middle } from './cut';
import { CUTS } from './index';
import { dealt, tilesOf } from './news';

describe('dealing the holes out', () => {
  const [view, at] = [{ w: 1748, h: 918 }, { x: 1481, y: 459 }];
  const board = { x: 50, y: 150, w: 1648, h: 900 };
  for (const n of [1, 2, 13, 48])
    it(`gives each of ${n} a place of its own`, () => {
      const holes = sourceDots(n).dots.map((d) => ({ x: at.x + d.x - 9, y: at.y + d.y - 9, w: 18, h: 18 }));
      const got = dealt(holes, tilesOf(board, n, view, at.x), at, () => 4);
      expect([...got].sort((a, b) => a - b)).toEqual(holes.map((_, i) => i));
    });
  it('sends one that is already on that side to the far end', () => {
    const holes = sourceDots(12).dots.map((d) => ({ x: at.x + d.x - 9, y: at.y + d.y - 9, w: 18, h: 18 }));
    const tiles = tilesOf(board, 12, view, at.x);
    expect(middle(holes[dealt(holes, tiles, at, () => 4)[11]]).x).toBeLessThan(at.x);
  });
});

describe('a board of flaps in a cut', () => {
  const matters = flaps.cuts as (was: Shown, now: Shown, d: FlapData) => boolean;
  const line = { rows: ['A'], cols: 1, line: 0, face: 'mono' };
  const at = (into: number, out: number): Shown => ({ into, out, near: true });
  it('is painted only while they turn', () => {
    expect(matters(at(0.3, 0), at(0.4, 0), line)).toBe(false);
    expect(matters(at(0.65, 0), at(0.75, 0), line)).toBe(true);
    expect(matters(at(0.98, 0), at(1, 0), line)).toBe(true);
    expect(matters(at(1, 0.1), at(1, 0.15), line)).toBe(true);
    expect(matters(at(1, 0.4), at(1, 0.5), line)).toBe(false);
    // Backwards, and past all of it in one go.
    expect(matters(at(1, 0.5), at(1, 0.1), line)).toBe(true);
    expect(matters(at(1, 0.5), at(1, 0), line)).toBe(true);
    expect(matters(at(1, 0.1), at(1, 0.15), { ...line, count: true })).toBe(false);
  });
});

describe('an opening that is only a colour', () => {
  it('is over before anything else of the next poster comes in', () => {
    const view = { w: 1366, h: 720 };
    const from = { x: 400, y: 200, w: 300, h: 300 };
    for (const [id, cut] of Object.entries(CUTS))
      for (let p = 0.005; p < 1; p += 0.005) {
        const look = cut.look(p, { view, small: false, dark: true, from, to: null, marks: {} });
        if (!look.plain) continue;
        expect(cut.top, id).toBe('next');
        expect(p, id).toBeLessThan(cut.words?.in?.[0] ?? 0.74);
        for (const part of ['piles', 'weave', 'board']) expect(look.parts?.[part]?.opacity ?? 0, `${id} ${part}`).toBe(0);
      }
  });
});
