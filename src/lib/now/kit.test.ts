import { describe, expect, it, vi } from 'vitest';
import type { Ctx, Moment, Painting } from './clock';
import { hasArrived, ratioFor, sameData, swiftRatioFor } from './clock';
import { crowd, crowdCap, fidgets, layCrowd, rowsOf, sheets, sheetsAcross, whoComes } from './crowd';
import { aperture, dayGone, dial, handAt } from './dials';
import { eachWords, emWidth, full, reels, spread, tally } from './maths';
import { PAINTS, ROLES, fade, toRgb, type Palette } from './palette';
import { dotAt, filled, HOLE, RIM, rimAt, ring } from './ring';
import { layMarks, marks } from './marks';
import { spiral } from './spiral';

const COUNTS = [0, 1, 2, 3, 5, 9, 40, 141, 399, 400, 401, 7050, 1_000_000];

/** A context that draws nothing and counts what it is asked to. Any NaN it is given is a broken drawing. */
function fakeCtx() {
  const calls: Record<string, number> = {};
  const ctx = new Proxy({} as Record<string, unknown>, {
    get: (own, key: string) =>
      key in own
        ? own[key]
        : (...args: unknown[]) => {
            calls[key] = (calls[key] ?? 0) + 1;
            for (const a of args.flat()) if (typeof a === 'number' && !Number.isFinite(a)) throw new Error(`${key} was given ${a}`);
          },
  });
  return { ctx: ctx as unknown as Ctx, calls };
}
const colours = Object.fromEntries([...ROLES, ...PAINTS].map((n) => [n, 'rgb(1, 2, 3)'])) as Palette;
const moment = (over: Partial<Moment> = {}): Moment => ({ t: 3, age: 3, changed: 1000, still: false, small: false, colours, at: null, now: 5000, into: 1, out: 0, sheet: null, ...over });
/** Lays a painting out and paints it at its start, in the middle, at rest and held. */
function run<D, L>(p: Painting<D, L>, data: D, size: { w: number; h: number }, small = false) {
  const lay = p.lay ? p.lay(size, data, null, { small, colours }) : (null as L);
  for (const over of [{ age: 0, t: 0 }, { age: 0.4, changed: 0.2 }, { at: { x: 10, y: 10 } }, {}]) p.paint(fakeCtx().ctx, size, lay, moment({ small, ...over }), data);
  const held = fakeCtx();
  p.paint(held.ctx, size, lay, moment({ small, still: true, age: 1000 }), data);
  // Part way through a cut in and a cut out, in its box and lifted out of it.
  for (const q of [0.01, 0.4, 0.99]) for (const sheet of [null, { x: -30, y: -90, w: 1366, h: 720 }]) {
    p.paint(fakeCtx().ctx, size, lay, moment({ small, out: q, sheet }), data);
    p.paint(fakeCtx().ctx, size, lay, moment({ small, into: q }), data);
  }
  return { lay, calls: held.calls };
}

describe('counting out marks', () => {
  it('draws one each up to the cap, then a round unit', () => {
    expect(tally(141, 400)).toEqual({ per: 1, marks: 141 });
    expect(tally(401, 400)).toEqual({ per: 2, marks: 201 });
    expect(tally(7050, 400)).toEqual({ per: 20, marks: 353 });
    for (const n of COUNTS) for (const cap of [1, 7, 180, 400]) {
      const { per, marks } = tally(n, cap);
      expect(marks).toBeLessThanOrEqual(cap);
      expect(marks * per).toBeGreaterThanOrEqual(n);
    }
  });
  it('has no marks for nothing, unknown or nonsense', () => {
    for (const n of [0, null, undefined, NaN, -4, Infinity]) expect(tally(n, 10)).toEqual({ per: 1, marks: 0 });
  });
  it('says the unit it used', () => {
    expect(eachWords('figure', 1, 'visitor', 'visitors')).toBe('One figure, one visitor');
    expect(eachWords('figure', 20, 'visitor', 'visitors')).toBe('One figure, 20 visitors');
  });
  it('spreads out without repeating itself', () => {
    for (const [n, k] of [[0, 3], [1, 3], [2, 2], [307, 9], [9, 307]]) {
      const at = spread(n, k);
      expect(new Set(at).size).toBe(Math.min(n, k));
      expect(at.every((i) => i >= 0 && i < n)).toBe(true);
    }
  });
});

describe('figures', () => {
  it('are whole digits until they stop being readable', () => {
    expect([null, 0, 11_300, 999_999, 1_900_000, 14_200_000].map(full)).toEqual(['—', '0', '11,300', '999,999', '1.9m', '14.2m']);
  });
  it('know how wide they will be', () => {
    expect(emWidth('111')).toBeLessThan(emWidth('141'));
    expect(emWidth('7,050')).toBeGreaterThan(emWidth('705'));
    expect(emWidth('')).toBeGreaterThan(0);
  });
  it('roll each digit from the one it was, lined up from the right', () => {
    expect(reels('99', '100')).toEqual([{ ch: '1', from: 0 }, { ch: '0', from: 9 }, { ch: '0', from: 9 }]);
    expect(reels(null, '1.9m')).toEqual([{ ch: '1', from: 0 }, { ch: '.', from: null }, { ch: '9', from: 0 }, { ch: 'm', from: null }]);
  });
});

describe('the clock', () => {
  it('starts a drawing once enough of it can be seen, however tall it is', () => {
    expect(hasArrived({ top: 900, bottom: 1400 }, 900)).toBe(false);
    expect(hasArrived({ top: 700, bottom: 1200 }, 900)).toBe(true);
    expect(hasArrived({ top: 500, bottom: 5500 }, 900)).toBe(true);
    expect(hasArrived({ top: -400, bottom: -10 }, 900)).toBe(false);
  });
  it('never asks for more pixels than a phone will give', () => {
    expect(ratioFor({ w: 1440, h: 500 }, 3)).toBe(2);
    expect(ratioFor({ w: 1440, h: 4000 }, 2)).toBeLessThan(1.2);
    expect(ratioFor({ w: 0, h: 0 }, 1)).toBe(1);
  });
  it('is coarser while a cut moves, but only where that is worth a second canvas', () => {
    const view = { w: 1748, h: 918 };
    const swift = swiftRatioFor(view, 1.75)!;
    expect(view.w * view.h * swift ** 2).toBeLessThan(1_800_000);
    expect(swift).toBeGreaterThanOrEqual(0.75);
    expect(swiftRatioFor(view, 1)).toBeNull();
    expect(swiftRatioFor({ w: 300, h: 300 }, 2)).toBeNull();
    expect(swiftRatioFor({ w: 3800, h: 2000 }, 1.5)).toBe(0.75);
  });
  it('knows the same figures in a new object are not news', () => {
    expect(sameData({ a: [1] }, { a: [1] })).toBe(true);
    expect(sameData({ a: [1] }, { a: [2] })).toBe(false);
  });
});

describe('the spiral', () => {
  it('fills its sheet a little at a time, or all at once if it is wanted first', () => {
    let dots = 0;
    vi.stubGlobal('OffscreenCanvas', class {
      width = 1;
      height = 1;
      getContext = () => new Proxy({} as Record<string, unknown>, { get: (own, key: string) => own[key] ?? (() => (key === 'fillRect' || key === 'arc' ? dots++ : 0)) });
    });
    const data = { sessions: 100, toolCalls: 9000 };
    const [size, how] = [{ w: 900, h: 900 }, { small: false, colours }];
    const [a, b] = [spiral.lay!(size, data, null, how), spiral.lay!(size, data, null, how)];
    expect(dots).toBe(0);
    let goes = 1;
    while (spiral.more!(a)) goes++;
    expect(goes).toBeGreaterThan(5);
    const all = dots;
    spiral.paint(fakeCtx().ctx, size, b, moment({ age: 9 }), data);
    expect(dots).toBe(all * 2);
    expect(spiral.more!(b)).toBe(false);
    vi.unstubAllGlobals();
  });
});

describe('the palette', () => {
  it('turns a mixed colour into one every canvas takes', () => {
    expect(toRgb('color(srgb 1 0.5 0)')).toBe('rgb(255, 128, 0)');
    expect(toRgb('color(srgb 1 0 0 / 0.5)')).toBe('rgba(255, 0, 0, 0.5)');
    expect(toRgb('rgb(1, 2, 3)')).toBe('rgb(1, 2, 3)');
    expect(fade('rgb(1, 2, 3)', 0.5)).toBe('rgba(1, 2, 3, 0.5)');
  });
});

describe('the ring', () => {
  it('fills up over the real wait, and is full while asking', () => {
    const next = { from: 1000, ms: 30_000 };
    expect([1000, 16_000, 31_000, 90_000].map((now) => filled(next, now))).toEqual([0, 0.5, 1, 1]);
    expect(filled(null, 5)).toBe(1);
  });
  it('keeps every dot inside the hole and off its neighbours', () => {
    for (const n of [1, 2, 3, 5, 7, 8, 15, 40, 90]) {
      const dots = Array.from({ length: n }, (_, i) => dotAt(i, n, 1));
      for (const d of dots) expect(Math.hypot(d.x, d.y) + d.r).toBeLessThan(120);
      dots.forEach((a, i) => dots.slice(i + 1).forEach((b) => expect(Math.hypot(a.x - b.x, a.y - b.y)).toBeGreaterThan(a.r + b.r - 1)));
    }
  });
  it('draws anyone from nobody to thousands', () => {
    for (const here of [null, ...COUNTS]) for (const next of [null, { from: 0, ms: 30_000 }]) run(ring, { here, next }, { w: 528, h: 528 });
  });
});

describe('drawings in a cut', () => {
  it('push everybody in the O to the rim, clear of the ring and of the disc that opens', () => {
    for (const n of [1, 2, 7, 90]) for (let i = 0; i < n; i++) {
      const d = rimAt(i, n, 2);
      const far = Math.hypot(d.x, d.y);
      expect(far + d.r).toBeLessThan(HOLE * 200);
      expect(far - d.r).toBeGreaterThan(HOLE * 200 * RIM);
    }
  });
  it('take a number of any size apart', () => {
    for (const n of COUNTS) run(marks, n, { w: 1300, h: 430 });
    expect(layMarks({ w: 1300, h: 430 }, 265).marks).toHaveLength(265);
  });
});

describe('the crowd', () => {
  it('sends somebody in the colour of the next ground, or whoever there is, and always has an outline for them', () => {
    const size = { w: 1366, h: 390 };
    for (const [visitors, here] of [[0, 0], [1, 0], [1, 1], [17, 1], [52, 2], [900, 0]]) {
      const lay = layCrowd(size, { visitors, here }, null, false);
      const pale = whoComes(lay, 'paper');
      expect(!!pale).toBe(visitors > 0);
      expect(!!pale?.here).toBe(here > 0);
      for (const dark of [true, false]) {
        const m = crowd.mark!(size, lay, { visitors, here }, { small: false, dark });
        expect(m.lines!.length).toBeGreaterThanOrEqual(2);
        expect(m.spots?.length ?? 0).toBe(!dark && here ? 1 : dark && visitors === 1 && here ? 1 : 0);
        expect(m.x + m.w).toBeGreaterThan(0);
        expect(m.x).toBeLessThan(size.w);
      }
    }
  });
  it('has a place for everybody, whatever the rows', () => {
    for (const n of COUNTS.slice(0, -1)) for (const rows of [0, 1, 6, 10]) expect(rowsOf(n, rows).reduce((s, r) => s + r.count, 0)).toBe(n);
  });
  it('is one figure a visitor, with the right number waving, at every size', () => {
    for (const visitors of COUNTS) for (const [w, h, small] of [[1440, 480, false], [390, 545, true], [320, 545, true], [1920, 560, false]] as const) {
      for (const here of [0, 1, 3, 150]) {
        const { per, marks } = tally(visitors, crowdCap(small));
        const lay = layCrowd({ w, h }, { visitors, here }, null, small);
        expect(lay.people).toHaveLength(marks);
        expect(lay.people.filter((p) => p.here)).toHaveLength(Math.min(marks, Math.ceil(here / per)));
        expect(lay.people.every((p) => Number.isFinite(p.x + p.y) && p.u > 0 && p.y < h)).toBe(true);
      }
    }
  });
  it('keeps people where they were when one more turns up', () => {
    const size = { w: 1440, h: 480 };
    const was = layCrowd(size, { visitors: 141, here: 3 }, null, false);
    const now = layCrowd(size, { visitors: 142, here: 3 }, was, false);
    expect(now.people.filter((p) => p.fromY > size.h)).toHaveLength(1);
  });
  it('paints from nobody to a million, and an outline for nobody', () => {
    for (const visitors of COUNTS) run(crowd, { visitors, here: Math.min(3, visitors) }, { w: 1440, h: 480 });
    expect(run(crowd, { visitors: 0, here: 0 }, { w: 390, h: 545 }, true).calls.setLineDash).toBe(1);
  });
  it('fits every sheet of paper in its box', () => {
    for (const views of COUNTS) {
      const { marks } = tally(views, 1500);
      const { across, cell } = sheetsAcross({ w: 470, h: 132 }, marks);
      expect(Math.ceil(marks / across) * cell * (11 / 8.5)).toBeLessThanOrEqual(132 + cell * 1.3);
      expect(run(sheets, views, { w: 470, h: 132 }).calls.fillRect ?? 0).toBe(marks);
    }
  });
});

describe('the dials', () => {
  it('tell the London day, summer and winter', () => {
    expect(dayGone(new Date('2026-12-21T06:00:00Z'))).toBeCloseTo(0.25);
    expect(dayGone(new Date('2026-07-21T23:00:00Z'))).toBe(0);
  });
  it('point where they should, and one has no hand', () => {
    expect(handAt({ kind: 'every', ms: 300_000 }, 0, 75_000)).toBe(0.25);
    expect(handAt({ kind: 'poll', next: { from: 0, ms: 30_000 } }, 15_000, 0)).toBe(0.5);
    expect(handAt({ kind: 'once' }, 0, 0)).toBeNull();
    for (const d of [{ kind: 'once' }, { kind: 'day' }, { kind: 'poll', next: null }] as const) for (const w of [0, 3, 84, 300]) run(dial, d, { w, h: w });
  });
});

describe('small movements', () => {
  it('keep a handful of the crowd busy, whatever its size', () => {
    for (const n of COUNTS) for (const t of [0, 0.4, 9.7, 5000]) {
      const busy = fidgets(t, n);
      expect(busy.size).toBeLessThanOrEqual(Math.min(7, n));
      for (const [who, far] of busy) {
        expect(who).toBeGreaterThanOrEqual(0);
        expect(who).toBeLessThan(n);
        expect(far).toBeGreaterThanOrEqual(-1e-9);
        expect(far).toBeLessThanOrEqual(1);
      }
    }
  });
  it('open the shutter, snap it once, and leave it open', () => {
    expect(aperture(0)).toBeCloseTo(0);
    expect(aperture(1.2)).toBeGreaterThan(0.95);
    expect(Math.min(...Array.from({ length: 60 }, (_, i) => aperture(1.3 + i * 0.01)))).toBeLessThan(0.1);
    for (const age of [3, 60, 9000]) expect(aperture(age)).toBeCloseTo(1);
  });
});
