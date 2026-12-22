// The study's paintings and cuts, run without a browser: every one is painted arriving,
// pointed at, being left and held still, at both layouts, with a full count, a single one
// and none at all.
import { describe, expect, it } from 'vitest';
import type { Ctx, Moment, Painting, Size } from '$lib/now/clock';
import { shifted } from '$lib/now/clock';
import type { Mark, Scene, Shape } from '$lib/now/cuts/cut';
import { PAINTS, ROLES, type Palette } from '$lib/now/palette';
import { chain, settled } from './chain';
import { Load, wall, yard } from './crane';
import { OURS } from './cuts';
import { doorway, request } from './doorway';
import { eye } from './eye';
import { figure } from './figure';
import { blink, Spring, wander, wrap } from './kit';
import { knock } from './knock';
import { library, shelving, stock } from './library';
import { height, piles } from './piles';
import { pocket } from './pocket';
import { queue } from './queue';
import { attempt, strongroom } from './strongroom';

/** Refuses anything that is not a number, and any radius below nought. */
const ctx = new Proxy({} as Record<string, unknown>, {
  get: (own, key: string) =>
    key in own ? own[key] : (...args: unknown[]) => {
      for (const a of args.flat()) if (typeof a === 'number' && !Number.isFinite(a)) throw new Error(`${key} was given ${a}`);
      if (((key === 'arc' || key === 'ellipse') && (args[2] as number) < 0) || (key === 'ellipse' && (args[3] as number) < 0)) throw new Error(`${key} was given ${args.join()}`);
    },
}) as unknown as Ctx;
const colours = Object.fromEntries([...ROLES, ...PAINTS].map((n, i) => [n, `rgb(${i}, 2, 3)`])) as Palette;
const SIZES: [Size, boolean][] = [[{ w: 1366, h: 420 }, false], [{ w: 390, h: 440 }, true], [{ w: 60, h: 60 }, true]];

function run<D, L>(p: Painting<D, L>, ...all: D[]) {
  for (const data of all) for (const [size, small] of SIZES) {
    let lay = p.lay ? p.lay(size, data, null, { small, colours }) : (null as L);
    const at = (over: Partial<Moment>) => p.paint(ctx, size, lay, { t: 3, age: 3, changed: 1000, still: false, small, colours, at: null, now: 5000, into: 1, out: 0, sheet: null, ...over }, data);
    for (let t = 0; t < 14; t += 0.17) at({ t, age: t, changed: t });
    // The pointer goes right across it, and off the edge.
    for (let i = 0; i <= 30; i++) at({ t: 14 + i * 0.03, age: 14, at: { x: (i / 25) * size.w, y: Math.abs(Math.sin(i / 9)) * size.h } });
    for (let out = 0; out <= 1; out += 0.1) at({ t: 16 + out, age: 16, out });
    lay = p.lay ? p.lay(size, data, lay, { small, colours }) : lay;
    at({ t: 17, age: 17 });
    at({ still: true, age: 1000 });
    if (p.mark) for (const v of Object.values(p.mark(size, lay, data, { small, dark: true }))) if (typeof v === 'number') expect(Number.isFinite(v)).toBe(true);
  }
}

describe('the paintings', () => {
  it('the eye, awake, asleep, tiny, and with no time for a question', () => {
    const times = Array.from({ length: 22 }, (_, i) => `${i}:00`);
    run(eye, { slots: 22, done: 9, asleep: false, times, cuts: true }, { slots: 22, done: 22, asleep: true, times }, { slots: 1, done: 0, asleep: false, times, tiny: true }, { slots: 0, done: 0, asleep: false, times: [] });
  });
  it('the queue, from nobody to a crowd', () => {
    for (const n of [0, 1, 15, 40]) run(queue, { people: Array.from({ length: n }, (_, i) => ({ id: `${i}`, says: 'somewhere an idea can come from' })) });
  });
  it('the crane, over an empty yard, a silent one and a full one', () => {
    for (const n of [null, 0, 1, 9, 150]) {
      run(yard, { lanes: ['a', 'b', 'c'].map((id) => ({ id, name: `Lane ${id}`, n })), lifting: 'b' });
      run(wall, { asked: n });
    }
    run(yard, { lanes: [], lifting: 'b' });
  });
  it('the piles', () => {
    run(piles, { sheets: [0, 0, 0] }, { sheets: [66, 1, 1] }, { sheets: [3, 70, 12] });
  });
  it('the phone and its doors', () => {
    run(pocket, { doors: [], names: {} }, { doors: Array.from({ length: 133 }, (_, i) => `part-${i % 27}`), names: { 'part-1': 'One' } });
  });
  it('the chain, whole and cut', () => {
    run(chain, { n: 5, broken: -1, selected: 0 }, { n: 5, broken: 0, selected: 0 }, { n: 5, broken: 4, selected: 2 }, { n: 1, broken: 0, selected: 0 });
  });
  it('the library', () => {
    run(library, { n: 0 }, { n: 1 }, { n: 400 });
  });
  it('whoever is at the door, or running at it', () => {
    run(knock, { phones: 1, watches: 1 }, { phones: 0, watches: 0 });
    run(doorway, { mode: 'paired' }, { mode: 'stranger' });
    run(strongroom, null);
    run(figure, { tall: 166, shape: 0, fill: 'orange', going: 'web' });
  });
});

describe('what makes them seem alive', () => {
  it('a spring gets there and stops, whatever the frame rate', () => {
    for (const dt of [0.004, 0.016, 0.05]) {
      const s = new Spring(0);
      for (let t = 0; t < 3; t += dt) s.to(10, dt);
      expect(s.x).toBeCloseTo(10, 2);
      expect(Math.abs(s.v)).toBeLessThan(0.05);
    }
  });
  it('a load lags behind its trolley, and comes to rest', () => {
    const l = new Load();
    let x = 0;
    for (let i = 0; i < 20; i++) l.step((x += 12), 120, 0.016);
    expect(l.a).toBeLessThan(0);
    for (let i = 0; i < 1200; i++) l.step(x, 120, 0.016);
    expect(Math.abs(l.a)).toBeLessThan(0.02);
  });
  it('eyes are open nearly all the time, and look somewhere', () => {
    const open = Array.from({ length: 4000 }, (_, i) => blink(i * 0.05, 3));
    expect(open.filter((v) => v > 0.95).length / open.length).toBeGreaterThan(0.9);
    expect(Math.min(...open)).toBeLessThan(0.4);
    for (let i = 0; i < 400; i++) { const w = wander(i * 0.1, 2); expect(Math.hypot(w.x, w.y)).toBeLessThan(1.5); }
  });
  it('a chain hangs between its ends, and falls to the ground when it is cut', () => {
    const [from, to] = [{ x: 44, y: 104 }, { x: 900, y: 104 }];
    const long = (856 * 1.045) / 5;
    const whole = settled(5, -1, from, to, long);
    expect(whole.bits[0]).toMatchObject(from);
    expect(whole.bits[5]).toMatchObject(to);
    expect(whole.bits[2].y).toBeGreaterThan(130);
    const cut = settled(5, 2, from, to, long);
    expect(cut.halves![0].y).toBeGreaterThan(260);
    expect(cut.halves![1].y).toBeGreaterThan(260);
  });
  it('the stamp waits, comes down on the paper, and goes back up', () => {
    expect(height(-1)).toBe(1);
    expect(height(0.34)).toBeCloseTo(1.42, 1);
    expect(height(0.6)).toBe(0);
    expect(height(3)).toBe(1);
  });
  it('the builder never gets through the door, and a stranger never gets a request in', () => {
    for (let s = 0; s < 5; s += 0.01) {
      expect(attempt(s).x).toBeLessThanOrEqual(266);
      expect(request(s, false).in).toBe(0);
      expect(request(s, false).q).toBeLessThanOrEqual(1);
    }
    expect(request(4, true).in).toBe(1);
  });
  it('every book is on a shelf and inside it', () => {
    for (const w of [320, 390, 800, 1366, 2400]) {
      const { books, rows } = stock(420, w);
      expect(books.length).toBe(420);
      for (const b of books) { expect(b.x + b.w).toBeLessThanOrEqual(w); expect(b.row).toBeLessThan(rows); expect(b.h).toBeLessThan(shelving(w).row - 8); }
    }
  });
  it('wraps words without losing any', () => {
    expect(wrap('something I asked for in chat that it could not do', 14).join(' ')).toBe('something I asked for in chat that it could not do');
  });
});

/** Whether `s` shows the point. Even-odd is not used by any of these. */
function shows(s: Shape, x: number, y: number): boolean {
  if (s === 'all') return true;
  if (s === 'nothing') return false;
  if ('r' in s) return Math.hypot(x - s.x, y - s.y) <= s.r;
  return s.polys.some((pts) => {
    let inside = false;
    for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
      const [[ax, ay], [bx, by]] = [pts[i], pts[j]];
      if (ay > y !== by > y && x < ((bx - ax) * (y - ay)) / (by - ay) + ax) inside = !inside;
    }
    return inside;
  });
}

describe.each([[1366, 711], [390, 787], [2560, 1380]])('the cuts at %i by %i', (w, h) => {
  const view = { w, h };
  const marks: Mark[] = [{ x: w * 0.2, y: h * 0.6, w: 60, h: 60 }, { x: w - 90, y: 20, w: 40, h: 40 }];
  const pile = shifted(piles.mark!({ w: w / 2, h: h * 0.8 }, piles.lay!({ w: w / 2, h: h * 0.8 }, { sheets: [66, 1, 1] }, null, { small: w < 800, colours }), { sheets: [66, 1, 1] }, { small: w < 800, dark: true }), w / 2, 60);

  it.each(Object.keys(OURS))('%s begins at the thing it grows from and ends with the whole view', (id) => {
    for (const from of [...marks, pile]) {
      const scene: Scene = { view, small: w < 800, dark: true, from, to: null, marks: {} };
      const area = (p: number) => {
        let n = 0;
        const { clip } = OURS[id].look(p, scene);
        for (let i = 0; i < 24; i++) for (let j = 0; j < 14; j++) if (shows(clip, ((i + 0.5) / 24) * w, ((j + 0.5) / 14) * h)) n++;
        return n / (24 * 14);
      };
      expect(area(0.004)).toBeLessThan(0.12);
      const end = OURS[id].look(0.999, scene).clip;
      for (const [x, y] of [[2, 2], [w - 2, 2], [2, h - 2], [w - 2, h - 2], [w / 2, h / 2]]) expect(shows(end, x, y), `${id} at ${x},${y}`).toBe(true);
      for (let p = 0.005; p < 1; p += 0.02) OURS[id].look(p, scene).over?.(ctx, { from: colours, to: colours });
    }
  });
});
