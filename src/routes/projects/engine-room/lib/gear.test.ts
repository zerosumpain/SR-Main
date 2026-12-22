import { describe, expect, it } from 'vitest';
import { cog, meshed, pitch } from './gear';

const near = (a: number, whole = 1) => Math.abs(a - Math.round(a / whole) * whole);

describe('gears', () => {
  const a = { n: 14, r: 172, tooth: 28 };
  const c = { n: 7, r: 79, tooth: 28 };
  it('puts a tooth in a gap, whichever way the second gear stands and however far they have turned', () => {
    for (const [g, way] of [[a, 0], [a, 0.13], [c, 0.25], [c, 0.4]] as const) {
      const phase = meshed(a, 0.03, way, g);
      for (const turned of [0, 0.01, 0.3]) {
        // The first turns on, the second turns back by the ratio of their teeth.
        const one = (way - 0.03 - turned) * a.n;
        const two = (way + 0.5 - phase + (turned * a.n) / g.n) * g.n;
        expect(near(one + two - 0.5)).toBeLessThan(1e-9);
      }
    }
  });
  it('keeps teeth the same size when the sizes match the teeth', () => {
    expect(pitch(a) / a.n).toBeCloseTo(pitch(c) / c.n, 5);
  });
  it('draws a closed outline, with a second one for the hole', () => {
    expect(cog(a).match(/Z/g)).toHaveLength(1);
    expect(cog(a, 0, 40).match(/Z/g)).toHaveLength(2);
    expect(cog(a)).not.toMatch(/NaN/);
  });
});
