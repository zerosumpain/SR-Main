import { describe, expect, it } from 'vitest';
import { dive, sea, SETTLED } from '../sea';
import { uncoiled } from './agents';
import { curtain, pushed } from './curtain';
import type { Pt, Scene } from './cut';
import { lines } from './lines';

describe('the curtain', () => {
  it('keeps every thread out of the gap, in the order it hung', () => {
    for (const [view, small, cloth] of [[{ w: 1366, h: 720 }, false, { x: 0, y: 290, w: 1366, h: 430 }], [{ w: 390, h: 796 }, true, { x: 0, y: 130, w: 390, h: 640 }]] as const)
      for (let p = 0.05; p < 1; p += 0.05) {
        const c = curtain(p, cloth, view, small);
        for (const away of [0, 0.3, 0.5, 1].map((f) => f * (small ? view.w : view.h))) {
          let last = -Infinity;
          for (let along = 20; along < 760; along += 7) {
            const at = pushed(c, along, away);
            expect(Math.abs(at - c.seam)).toBeGreaterThanOrEqual(Math.min(Math.abs(along - c.seam), c.half(away)) - 1e-9);
            expect(at).toBeGreaterThan(last);
            last = at;
          }
        }
      }
  });
});

describe('the orange arm', () => {
  it('starts as the curl it is and ends hanging straight', () => {
    const curl = Array.from({ length: 41 }, (_, i): Pt => [Math.cos(i / 17) * (40 + i * 8), Math.sin(i / 17) * (40 + i * 8)]);
    uncoiled(curl, 0, [900, 300], 500).forEach(([x, y], i) => {
      expect(x).toBeCloseTo(curl[i][0]);
      expect(y).toBeCloseTo(curl[i][1]);
    });
    const hung = uncoiled(curl, 1, [900, 300], 500);
    expect(hung.every(([x]) => Math.abs(x - 900) < 1e-6)).toBe(true);
    expect(hung[40][1]).toBeCloseTo(800);
  });
});

describe('the strip that widens', () => {
  it('begins along its own edges, wherever it ends', () => {
    const view = { w: 1366, h: 720 };
    for (const [printed, tests] of [[95_490, 170_245], [2_400_000, 300_000], [50_000, null]] as const) {
      const d = dive(printed, tests);
      const strip = sea.mark!({ w: view.w, h: 300 }, null, { i: 0, floor: d.floor, lines: d.lines, tests: d.tests }, { small: false, dark: true });
      const from = { ...strip, y: strip.y - 480, lines: strip.lines!.map((l) => l.map(([x, y]): Pt => [x, y - 480])) };
      const { clip } = lines.look(SETTLED + 0.001, { view, small: false, dark: true, from, to: null, marks: { strip: from } } as Scene);
      if (typeof clip === 'string' || !('polys' in clip)) throw new Error('no strip');
      for (const [x, y] of clip.polys[0]) {
        expect(x).toBeGreaterThan(strip.x - 30);
        expect(x).toBeLessThan(strip.x + strip.w + 30);
        expect(y).toBeLessThan(Math.max(0, from.y + from.h + 16));
      }
    }
  });
});
