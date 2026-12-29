import { describe, expect, it } from 'vitest';
import { fieldOf } from './field';
import type { Pulse } from './pulse';
import { speedSaid, speedShort } from './words';

const p = (popularity: number | null, velocity: number | null): Pulse => ({ popularity, velocity, perHour: popularity === null ? null : 12, measured: true, trend: 'rising', line: [] });
const gap = { x: 0.05, y: 0.08 };

describe('the field', () => {
  it('puts popular up, quick to the right, and lights what is about the reader', () => {
    const f = fieldOf(['a', 'b'], { a: p(1, 0), b: p(0, 1) }, { b: 0.7 }, ['b'], gap);
    expect(f.dots).toEqual([{ key: 'b', x: 1, y: 0, about: 0.7, lit: true, place: 1 }, { key: 'a', x: 0, y: 1, about: 0, lit: false, place: null }]);
  });
  it('leaves no dot under another, and none off the edge', () => {
    const keys = Array.from({ length: 30 }, (_, i) => `k${i}`);
    const { dots } = fieldOf(keys, Object.fromEntries(keys.map((k) => [k, p(1, 1)])), {}, [], gap);
    for (const a of dots) {
      expect(a.x >= 0 && a.x <= 1 && a.y >= 0 && a.y <= 1).toBe(true);
      for (const b of dots) if (a !== b) expect(((a.x - b.x) / gap.x) ** 2 + ((a.y - b.y) / gap.y) ** 2).toBeGreaterThanOrEqual(0.999);
    }
  });
  it('has nowhere to put a story nobody counts, and says which', () => {
    expect(fieldOf(['g', 'h', 'a'], { g: p(null, null), h: p(null, null), a: p(1, 1) }, { h: 0.9 }, [], gap)).toMatchObject({ dots: [{ key: 'a' }], uncounted: ['h', 'g'] });
  });
});

describe('speed in words', () => {
  it('says how it knows', () => {
    expect(speedSaid(p(1, 1))).toBe('gaining 12 votes and comments an hour, and speeding up');
    expect(speedSaid({ ...p(1, 1), measured: false, trend: null })).toBe('about 12 votes and comments an hour so far');
    expect(speedSaid(p(null, null))).toBeNull();
    expect([speedShort(p(1, 1)), speedShort(p(null, null))]).toEqual(['+12 an hour, speeding up', null]);
  });
});
