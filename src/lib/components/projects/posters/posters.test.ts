import { describe, expect, it } from 'vitest';
import { PROJECT_CARDS } from '$lib/projects/cards';
import { toEntries, type ProjectFamily } from '$lib/projects/views';
import type { Scene } from '$lib/now/cuts/cut';
import { WALL } from './cuts';
import { FAMILIES, across, columnsFor, groundOf, nameOf, stack } from './posters';

const { hand } = toEntries(PROJECT_CARDS, [], () => true);

describe('groundOf', () => {
  it('never gives a project the colour of the poster it stands on', () => {
    for (const e of hand) expect(groundOf(e), e.key).not.toBe(FAMILIES.find((f) => f.id === e.family)!.ground);
  });
  it('answers for one nobody has chosen a colour for', () => {
    for (const f of FAMILIES) for (let n = 1; n < 9; n++) expect(groundOf({ key: 'constructor', family: f.id, n })).not.toBe(f.ground);
  });
});

describe('nameOf', () => {
  it('takes the name off the front of a title', () => {
    expect(nameOf('The Engine Room — Daydream, Build and the App')).toEqual({ name: 'The Engine Room', rest: 'Daydream, Build and the App' });
    expect(nameOf('Hex')).toEqual({ name: 'Hex', rest: null });
  });
});

describe('across', () => {
  it('never leaves one on its own in the last row', () => {
    for (let n = 2; n < 40; n++) expect(n % across(n), `${n} across ${across(n)}`).not.toBe(1);
  });
});

describe('stack', () => {
  const many = (s: number, g: number, t: number, a: number): ProjectFamily[] => [...Array(s).fill('study'), ...Array(g).fill('game'), ...Array(t).fill('tool'), ...Array(a).fill('agent')];
  const cases = [hand.map((e) => e.family), many(0, 0, 0, 0), many(1, 0, 0, 0), many(0, 1, 0, 0), many(8, 3, 9, 2), many(2, 9, 9, 0), many(20, 1, 1, 6)];
  it('puts every block somewhere, on something that will hold it', () => {
    for (const families of cases) for (const wish of [9, 12]) {
      const cols = columnsFor(families, wish);
      const at = stack(families, cols);
      expect(new Set(at.map((b) => `${b.col},${b.level}`)).size).toBe(families.length);
      at.forEach((b, i) => {
        expect(b.col).toBeGreaterThanOrEqual(0);
        expect(b.col).toBeLessThan(cols);
        if (!b.level) return;
        const under = at.findIndex((u) => u.col === b.col && u.level === b.level - 1);
        expect(under, `nothing under block ${i}`).toBeGreaterThanOrEqual(0);
        expect(['study', 'agent']).toContain(families[under]);
      });
    }
  });
});

describe('the cuts', () => {
  const scene = (w: number, h: number): Scene => ({ view: { w, h }, small: w < 821, dark: true, from: { x: w * 0.8, y: h - 110, w: 84, h: 84 }, to: null, marks: {} });
  const inside = (s: ReturnType<(typeof WALL)[string]['look']>['clip'], x: number, y: number): boolean => {
    if (s === 'all' || s === 'nothing') return s === 'all';
    if ('r' in s) return Math.hypot(x - s.x, y - s.y) <= s.r;
    let odd = false;
    for (const pts of s.polys) pts.forEach(([ax, ay], i) => {
      const [bx, by] = pts[(i + 1) % pts.length];
      if (ay > y !== by > y && x < ((bx - ax) * (y - ay)) / (by - ay) + ax) odd = !odd;
    });
    return odd;
  };
  it('begin no bigger than the block and end with the whole window', () => {
    for (const [name, cut] of Object.entries(WALL)) for (const [w, h] of [[1440, 850], [390, 790]]) {
      const s = scene(w, h);
      const [first, last] = [cut.look(0.0001, s).clip, cut.look(0.9999, s).clip];
      for (const [x, y] of [[1, 1], [w - 1, 1], [1, h - 1], [w - 1, h - 1], [w / 2, h / 2]]) {
        expect(inside(first, x, y), `${name} covers ${x},${y} at the start`).toBe(false);
        expect(inside(last, x, y), `${name} misses ${x},${y} at the end`).toBe(true);
      }
    }
  });
});
