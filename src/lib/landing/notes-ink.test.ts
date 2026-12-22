import { describe, expect, it } from 'vitest';
import { GATE_PITCH, inkLine, inkRing, inkTally, rng } from './notes-ink';

/** Every coordinate pair in a path, Bézier control points included. */
function points(d: string): Array<[number, number]> {
  return [...d.matchAll(/(-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?)/g)].map((m) => [Number(m[1]), Number(m[2])]);
}
/** Separate strokes in a path (one per M). */
const strokes = (d: string) => (d.match(/M/g) ?? []).length;

describe('the pen', () => {
  it('is seeded: the same seed draws the same stroke, another seed a different one', () => {
    expect(inkLine(rng(4), 0, 0, 100, 0)).toBe(inkLine(rng(4), 0, 0, 100, 0));
    expect(inkLine(rng(4), 0, 0, 100, 0)).not.toBe(inkLine(rng(5), 0, 0, 100, 0));
  });

  it('three takes of the ring differ, and each stays near its box', () => {
    const takes = [1, 2, 3].map((s) => inkRing(rng(s), 60, 50, 54, 44));
    expect(new Set(takes).size).toBe(3);
    for (const d of takes)
      for (const [x, y] of points(d)) {
        expect(Math.abs(x - 60)).toBeLessThanOrEqual(54 * 1.2);
        expect(Math.abs(y - 50)).toBeLessThanOrEqual(44 * 1.2);
      }
  });
});

describe('inkTally', () => {
  it('draws one stroke per deploy, gates of five as four uprights and a slash', () => {
    for (const c of [0, 1, 4, 5, 7, 10, 13]) {
      const t = inkTally(c, 48, 13, c);
      expect(strokes(t.d)).toBe(c);
      expect(t.more).toBe(0);
    }
  });

  it('keeps every stroke inside its cell', () => {
    const t = inkTally(15, 48, 13, 1);
    for (const [x, y] of points(t.d)) {
      expect(x).toBeGreaterThanOrEqual(0);
      expect(x).toBeLessThanOrEqual(48);
      expect(y).toBeGreaterThanOrEqual(0);
      expect(y).toBeLessThanOrEqual(13);
    }
  });

  it('never squeezes strokes past counting: a crowded day says "+n" for the rest', () => {
    const w = 48;
    const fit = Math.floor((w + 4) / GATE_PITCH);
    expect(fit).toBe(3);
    const t = inkTally(23, w, 13, 2);
    // Two gates drawn (10), and the other 13 said in figures.
    expect(strokes(t.d)).toBe(10);
    expect(t.more).toBe(13);
    expect(t.moreX).toBe(2 * GATE_PITCH);
  });
});
