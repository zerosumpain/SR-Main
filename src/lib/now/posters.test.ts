import { describe, expect, it } from 'vitest';
import type { Ctx, Moment, Painting } from './clock';
import { broken, cloth, CROSS_CAP, grownAt, layCloth, THREAD_CAP } from './cloth';
import { bestDay, columnAt, dayDots, DOT_CAP, layDays, topOf, touching, walkAt, walker, type Spot } from './days';
import { boardRows, countFlaps, COUNT_FLAPS, flapAt, flaps, lampCap, lamps, lampWorth } from './flaps';
import { layMarks, MARK_CAP, marks } from './marks';
import { tally } from './maths';
import { PAINTS, ROLES, type Palette } from './palette';
import { pile, PILE_CAP, sheetsIn, sheetWorth } from './paper';
import { along, dotWorth, layPipes, pipework, track, warAndPeace } from './pipes';
import { grooves, rim, SLIP_CAP, sourceDots, turnTo } from './record';

const COUNTS = [0, 1, 2, 3, 7, 28, 48, 265, 899, 900, 1234, 14_600, 1_250_000];
const WIDE = { w: 1354, h: 520 };
const PHONE = { w: 350, h: 460 };

/** Draws nothing, counts what it is asked, and throws on NaN or a radius below nought. */
function fakeCtx() {
  const calls: Record<string, number> = {};
  const ctx = new Proxy({} as Record<string, unknown>, {
    get: (own, key: string) =>
      key in own
        ? own[key]
        : (...args: unknown[]) => {
            calls[key] = (calls[key] ?? 0) + 1;
            for (const a of args.flat()) if (typeof a === 'number' && !Number.isFinite(a)) throw new Error(`${key} was given ${a}`);
            if (key === 'arc' && (args[2] as number) < 0) throw new Error(`arc was given a radius of ${args[2]}`);
          },
  });
  return { ctx: ctx as unknown as Ctx, calls };
}
const colours = Object.fromEntries([...ROLES, ...PAINTS].map((n) => [n, 'rgb(1, 2, 3)'])) as Palette;
const moment = (over: Partial<Moment> = {}): Moment => ({ t: 3, age: 3, changed: 1000, still: false, small: false, colours, at: null, now: 5000, into: 1, out: 0, sheet: null, ...over });
/** Paints it arriving, changing, pointed at, at rest and held. `calls` is the held picture. */
function run<D, L>(p: Painting<D, L>, data: D, size: { w: number; h: number }, small = false) {
  const lay = p.lay ? p.lay(size, data, null, { small, colours }) : (null as L);
  for (const over of [{ age: 0, t: 0 }, { age: 0.4 }, { age: 1.7, changed: 0.2 }, { age: 9, t: 9, at: { x: 40, y: 40 } }, { age: 70, t: 70 }]) p.paint(fakeCtx().ctx, size, lay, moment({ small, ...over }), data);
  const held = fakeCtx();
  const again = p.paint(held.ctx, size, lay, moment({ small, still: true, age: 1000 }), data);
  return { lay, calls: held.calls, again };
}

describe('28 days of dots', () => {
  const spread = (n: number) => Array.from({ length: 28 }, (_, i) => Math.floor((n / 28) * (0.4 + ((i * 11) % 13) / 10)));
  it('fits every column, whatever the traffic', () => {
    for (const n of [...COUNTS, 260_000]) for (const size of [WIDE, PHONE]) {
      const l = layDays(size, spread(n));
      expect(l.dots.reduce((a, b) => a + b, 0)).toBeLessThanOrEqual(DOT_CAP + 28);
      for (let i = 0; i < 28; i++) expect(topOf(l, i).y).toBeGreaterThan(60);
      expect(l.across * l.pitch).toBeLessThanOrEqual(l.cw);
      expect(l.settled).toBeLessThan(3.5);
    }
  });
  it('paints from nobody to a quarter of a million, and one busy day alone', () => {
    for (const n of COUNTS) run(dayDots, spread(n), WIDE);
    run(dayDots, [...Array(27).fill(0), 1], PHONE);
    run(dayDots, [], WIDE);
    expect(run(dayDots, spread(265), WIDE).again).toBe(false);
  });
  it('walks a day a second, rests at the end, and starts again', () => {
    expect([0, 1.2, 26.9, 27.5, 30.9, 31.2].map((s) => walkAt(s, 28).day)).toEqual([0, 1, 26, 27, 27, 0]);
    expect(walkAt(28, 28).hop).toBe(0);
    expect(walkAt(3, 1).day).toBe(0);
  });
  it('says which day it is on, and goes to the one picked, even held still', () => {
    const counts = spread(1234);
    const told: Spot[] = [];
    const p = walker((s) => told.push(s));
    const size = WIDE;
    const show = (pick: number | null, over: Partial<Moment>) => {
      const d = { counts, pick };
      p.paint(fakeCtx().ctx, size, p.lay!(size, d, null, { small: false, colours }), moment({ age: 9, ...over }), d);
      return told.at(-1)!;
    };
    expect(show(null, { t: 10 }).day).toBe(0);
    expect(show(null, { t: 13.1 }).day).toBe(3);
    expect(show(20, { t: 13.2 }).day).toBe(20);
    expect(show(null, { t: 14 }).day).toBe(20);
    expect(show(null, { still: true })).toMatchObject({ day: bestDay(counts), out: false });
    expect(show(5, { still: true })).toMatchObject({ day: 5, out: true });
  });
  it('uses the room it has, so an ordinary month is not a row of stumps', () => {
    for (const n of [600, 2000, 9000, 60_000]) for (const size of [{ w: 1354, h: 420 }, { w: 350, h: 420 }]) {
      const l = layDays(size, spread(n));
      expect((l.base - Math.min(...l.dots.map((_, i) => topOf(l, i).y))) / (size.h - 92)).toBeGreaterThan(0.75);
    }
  });
  it('knows when two labels would touch', () => {
    expect(touching([0, 0, 10, 10], [9, 9, 20, 20])).toBe(true);
    expect(touching([0, 0, 10, 10], [10, 0, 20, 10])).toBe(false);
  });
  it('knows which column a finger is on', () => {
    expect([columnAt(0, 280, 28), columnAt(279, 280, 28), columnAt(-1, 280, 28), columnAt(281, 280, 28), columnAt(5, 0, 0)]).toEqual([0, 27, null, null, null]);
  });
});

describe('piles of paper', () => {
  it('uses one unit for every pile, and always leaves a sheet for one view', () => {
    const views = [642, 418, 3, 1];
    const per = sheetWorth(views);
    expect(per).toBe(10);
    expect(views.map((v) => sheetsIn(v, per))).toEqual([64, 42, 1, 1]);
    for (const n of COUNTS) expect(sheetsIn(n, sheetWorth([n]))).toBeLessThanOrEqual(PILE_CAP);
    expect(sheetWorth([])).toBe(1);
  });
  it('paints any pile', () => {
    for (const sheets of [0, 1, 2, 64]) for (const index of [0, 5]) run(pile, { sheets, index }, { w: 200, h: 90 });
  });
});

describe('the news record', () => {
  it('never has more grooves, holes or slips than can be seen', () => {
    for (const n of COUNTS) {
      expect(grooves(n).radii.length).toBeLessThanOrEqual(40);
      expect(grooves(n).radii.every((r) => r > 138 && r < 392)).toBe(true);
      const holes = sourceDots(n).dots;
      expect(holes.length).toBeLessThanOrEqual(48);
      expect(holes.every((d) => Math.hypot(d.x, d.y) < 125)).toBe(true);
      expect(run(rim(Math.PI), n, { w: 900, h: 900 }).calls.fillRect ?? 0).toBe(tally(n, SLIP_CAP).marks);
    }
  });
  it('measures round the short way', () => {
    expect(turnTo(Math.PI * 1.9)).toBeCloseTo(-Math.PI * 0.1);
  });
});

describe('the flap board', () => {
  it('sets a title in rows, and ends a long one early', () => {
    expect(boardRows('The bug that only happened on Tuesdays', 20)).toEqual({ rows: ['THE BUG THAT ONLY', 'HAPPENED ON TUESDAYS'], cut: false });
    const long = boardRows('word '.repeat(60), 18);
    expect(long.cut).toBe(true);
    expect(long.rows).toHaveLength(3);
    expect(long.rows[2]).toMatch(/\.\.\.$/);
  });
  it('fits any title: one long word, curly quotes, pictures, nothing', () => {
    for (const t of ['x'.repeat(200), '“Quoted” — it’s café №5 🙃', '', '🙃', '  ', 'a b '.repeat(40), 'Straße '.repeat(9)]) for (const cols of [18, 40]) {
      const { rows } = boardRows(t, cols);
      expect(rows.length).toBeLessThanOrEqual(3);
      expect(rows.every((r) => [...r].length <= cols)).toBe(true);
      run(flaps, { rows, cols, line: 1, face: 'monospace' }, { w: 400, h: 90 });
    }
    expect(boardRows('“Quoted” — it’s café 🙃', 40).rows).toEqual(['"QUOTED" - IT\'S CAFÉ']);
  });
  it('never loses a digit from the comment count', () => {
    expect([0, 1, 1059, 20_850, 123_456, 2_300_000].map(countFlaps)).toEqual(['     ', '    1', '1,059', '20850', ' 123K', ' 2.3M']);
    for (const n of COUNTS) expect(countFlaps(n)).toHaveLength(COUNT_FLAPS);
  });
  it('lights a lamp for every so many comments, to one scale', () => {
    expect(lampWorth(1059, false)).toBe(10);
    for (const most of COUNTS) for (const [size, small] of [[{ w: 1300, h: 12 }, false], [{ w: 350, h: 12 }, true]] as const) for (const comments of [0, 1, most]) {
      const { lay } = run(lamps, { comments: Math.min(comments, most), most, line: 1 }, size, small);
      expect(lay.lit).toBeLessThanOrEqual(lampCap(small));
      expect(lay.lit * lay.pitch).toBeLessThanOrEqual(size.w + 0.01);
      if (comments && most) expect(lay.lit).toBeGreaterThan(0);
    }
  });
  it('turns through other letters and lands on the right one', () => {
    expect(flapAt('E', ' ', 0, 0, 6).now).toBe(' ');
    expect(flapAt('E', ' ', 0, 0.2, 6).now).not.toBe('E');
    expect(flapAt('E', ' ', 0, 5, 6)).toEqual({ now: 'E', next: 'E', fall: 1 });
    expect(flapAt('7', '4', 0, 0.2, 6).now).toMatch(/\d/);
  });
});

describe('a number made of itself', () => {
  it('is made of exactly that many marks, up to the cap, all on the poster', () => {
    for (let n = 0; n <= 1000; n += n < 60 ? 1 : 47) for (const size of [WIDE, PHONE]) {
      const l = layMarks(size, n);
      expect(l.marks).toHaveLength(tally(n, MARK_CAP).marks);
      expect(l.marks.every((p) => p.x > 0 && p.x < size.w && p.y > 0 && p.y < size.h)).toBe(true);
    }
  });
  it('paints every figure, with the digits drawn behind when there are too few to read', () => {
    for (const n of COUNTS) run(marks, n, PHONE);
    expect(run(marks, 7, PHONE).lay.sparse).toBe(true);
    expect(run(marks, 265, PHONE).lay.sparse).toBe(false);
    expect(run(marks, 0, PHONE).calls.fillRect).toBeUndefined();
  });
});

describe('the pipework', () => {
  const SHARES = [[], [1], [0.6, 0.4], [0.5, 0.3, 0.2], [0.38, 0.25, 0.14, 0.12, 0.11], [0.98, 0.005, 0.005, 0.005, 0.005]];
  it('gives every model a pipe to its own wheel, from one to five of them', () => {
    for (const shares of SHARES) for (const [size, small] of [[{ w: 1440, h: 900 }, false], [{ w: 830, h: 900 }, false], [{ w: 390, h: 1100 }, true], [{ w: 320, h: 1000 }, true]] as const) {
      const b = layPipes(size, { shares, calls: 2131 }, small);
      expect(b).toHaveLength(shares.length);
      b.forEach((x, i) => {
        expect(x.wheel.x - x.wheel.r).toBeGreaterThan(0);
        if (!i) return;
        const last = b[i - 1].wheel;
        expect(Math.hypot(x.wheel.x - last.x, x.wheel.y - last.y)).toBeGreaterThan(x.wheel.r + last.r);
      });
      for (const calls of [0, 1, 2131, 106_000]) run(pipework, { shares, calls }, size, small);
    }
  });
  it('goes round its bends without a jump', () => {
    const t = track([[100, 0], [100, 80], [20, 80], [20, 200]], [30, 20]);
    for (let s = 0; s < t.long; s += 1) expect(Math.hypot(along(t, s + 1).x - along(t, s).x, along(t, s + 1).y - along(t, s).y)).toBeLessThan(1.01);
    expect(along(t, 1e6)).toEqual({ x: 20, y: 200 });
  });
  it('keeps the dots countable, and the books honest', () => {
    expect(dotWorth(2131)).toBe(1);
    expect(dotWorth(106_000)).toBeGreaterThan(1);
    expect(Math.round(warAndPeace(14_200_000))).toBe(18);
  });
});

describe('the cloth', () => {
  it('is finished when it says it is: every thread all the way down', () => {
    for (const threads of [1, 2, 24, 307, THREAD_CAP]) for (let i = 0; i < threads; i++) expect(grownAt(1, threads, i)).toBe(1);
    expect(grownAt(0, 307, 0)).toBe(0);
    expect(grownAt(0.5, 307, 306)).toBe(0);
  });
  it('snaps as many as went wrong, and never hides one', () => {
    expect([broken(307, 0.97), broken(307, 0.9999), broken(307, 1), broken(307, null), broken(0, 0.5), broken(1, 0)]).toEqual([9, 1, 0, 0, 0, 1]);
  });
  it('hangs any number of threads inside its poster', () => {
    for (const runs of COUNTS) for (const jobs of [0, 1, 21, 1050]) for (const [size, small] of [[{ w: 1440, h: 470 }, false], [{ w: 390, h: 640 }, true]] as const) {
      const d = { runs, jobs, bad: broken(runs, 0.97) };
      const l = layCloth(size, d, small);
      expect(l.threads).toBeLessThanOrEqual(THREAD_CAP);
      expect(l.cross).toBeLessThanOrEqual(CROSS_CAP);
      expect(l.from + l.threads * l.pitch).toBeLessThanOrEqual((small ? size.h : size.w) - l.from + 0.01);
      expect(new Set(l.snapped.map((s) => s.i)).size).toBe(l.snapped.length);
      run(cloth, d, size, small);
    }
  });
});
