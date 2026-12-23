import { describe, expect, it } from 'vitest';
import { piecesOf } from '../cloth';
import { Clearance, shareOf } from './clear';
import { box, circle, cropped, polys, type Cut, type Pt, type Scene } from './cut';
import { CUTS } from './index';
import { dash } from './plain';

const view = { w: 1366, h: 720 };
const b = { x: 100, y: 100, w: 200, h: 40 };
const point = { x: 700, y: 500, w: 0, h: 0 };
const scene: Scene = { view, small: false, dark: true, from: point, to: null, marks: {} };

describe('how much of some words a shape has', () => {
  it('is none, some or all, for every kind of shape', () => {
    expect([shareOf('all', b), shareOf('nothing', b)]).toEqual(['all', 'none']);
    expect([shareOf(circle(200, 120, 300), b), shareOf(circle(200, 120, 60), b), shareOf(circle(600, 600, 60), b)]).toEqual(['all', 'some', 'none']);
    expect([shareOf(box(0, 0, 400, 400), b), shareOf(box(0, 0, 200, 400), b), shareOf(box(0, 200, 400, 400), b)]).toEqual(['all', 'some', 'none']);
  });
  it('sees something thin that only passes through, and not a seam between two pieces', () => {
    expect(shareOf(polys([[[150, 0], [153, 0], [153, 400], [150, 400]]]), b)).toBe('some');
    expect(shareOf(polys([[[0, 0], [170, 0], [170, 400], [0, 400]], [[169, 0], [400, 0], [400, 400], [169, 400]]]), b)).toBe('all');
    // A hole in the middle of it.
    expect(shareOf(polys([[[0, 0], [400, 0], [400, 400], [0, 400]], [[150, 80], [250, 80], [250, 160], [150, 160]]], true), b)).toBe('some');
  });
});

describe('words and edges', () => {
  // It opens downwards, at an even rate, and gets to the words at a tenth of the way and is past them at a fifth.
  const down: Cut = { top: 'next', look: (p) => ({ clip: box(0, 0, view.w, p * 1000) }) };
  const up: Cut = { top: 'this', look: (p) => ({ clip: box(0, p * 1000, view.w, view.h) }) };
  it('go before it comes, and come when it has gone, whichever poster is on top', () => {
    for (const cut of [down, up]) {
      const c = new Clearance(cut, scene);
      const [, gone] = c.out({ x: 100, y: 120, w: 200, h: 100 });
      expect(gone).toBeGreaterThan(0.08);
      expect(gone).toBeLessThanOrEqual(0.12);
      const late = { x: 100, y: 600, w: 200, h: 90 };
      expect(c.in(late, { in: [0.5, 0.6] })[0]).toBeCloseTo(0.69, 1);
      expect(c.in(late, { in: [0.5, 0.6] })[0]).toBeGreaterThanOrEqual(0.69);
    }
  });
  it('keep to the usual time when nothing is in their way, or they are out of sight', () => {
    const c = new Clearance(down, scene);
    expect(c.out({ x: 0, y: 700, w: 99, h: 9 })).toEqual([0, 0.22]);
    expect(c.in({ x: 0, y: 20, w: 99, h: 9 })).toEqual([0.74, 0.95]);
    expect(c.in({ x: 0, y: 900, w: 99, h: 9 })).toEqual([0.74, 0.95]);
  });
  it('are all there at the end and not at all half way, in every cut there is', () => {
    for (const cut of [...Object.values(CUTS), dash])
      for (const at of [{ x: 40, y: 30, w: 200, h: 20 }, { x: 1100, y: 30, w: 220, h: 20 }, { x: 40, y: 300, w: 500, h: 300 }, b]) {
        const c = new Clearance(cut, scene);
        const [out, back] = [c.out(at, cut.words), c.in(at, cut.words)];
        expect(out[0]).toBeGreaterThanOrEqual(0);
        expect(out[1]).toBeGreaterThan(out[0]);
        expect(back[1]).toBeGreaterThan(back[0]);
        expect(back[1]).toBeLessThanOrEqual(1);
        expect(back[0]).toBeGreaterThanOrEqual(out[1]);
      }
  });
});

describe('a clip without what cannot be seen of it', () => {
  it('is the same inside the view, and goes no further', () => {
    const star: Pt[] = Array.from({ length: 24 }, (_, i) => [683 + Math.cos(i * 0.785) * (i % 2 ? 900 : 200), 360 + Math.sin(i * 0.785) * (i % 2 ? 900 : 200)]);
    const wide = polys([star, [[-500, 300], [3000, 300], [3000, 340], [-500, 340]]]);
    const s = cropped(wide, view);
    if (typeof s === 'string' || !('polys' in s)) throw new Error('nothing left');
    for (const [x, y] of s.polys.flat()) expect(x >= -8 && x <= view.w + 8 && y >= -8 && y <= view.h + 8).toBe(true);
    for (let x = 5; x < view.w; x += 37) for (let y = 5; y < view.h; y += 29) expect(shareOf(s, { x, y, w: 0.01, h: 0.01 })).toBe(shareOf(wide, { x, y, w: 0.01, h: 0.01 }));
  });
  it('is nothing if all of it is outside, and is left alone if none is', () => {
    expect(cropped(polys([[[-90, 0], [-50, 0], [-50, 50]]]), view)).toBe('nothing');
    const small = polys([[[10, 10], [50, 10], [50, 50]]]);
    expect(cropped(small, view)).toEqual(small);
  });
});

describe('the cloth on either side of the parting', () => {
  it('is only as long as there are threads', () => {
    const l = { from: 40, pitch: 12 };
    expect(piecesOf(l, 683, 200, 0)).toEqual([]);
    expect(piecesOf(l, 683, 200, 1)).toEqual([]);
    expect(piecesOf(l, 683, 700, 1)).toEqual([[40, 52]]);
    expect(piecesOf(l, 683, 200, 107).map((p) => p.map(Math.round))).toEqual([[483, 681], [685, 883]]);
  });
});
