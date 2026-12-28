import { describe, expect, it } from 'vitest';
import { CROSS, Onward, STAND, WAIT } from './onward';
import { foots, layStops, leaves, SLOW, STEADY, whereAt } from './tracks';

const V = 720;
const HZ = 60;
/** The third is a little taller than the window, and the fourth twice as tall. */
const HEIGHTS = [V, V, V + 60, V * 2, V];
describe.each([['the usual pace', STEADY], ["the front page's own", SLOW]])('going on by itself, at %s', (_name, pace) => {
  const stops = layStops(300, V, HEIGHTS, HEIGHTS.map(() => 1), pace);
  const last = stops.length - 1;
  const END = foots(stops[last]) + V;
  /** Somebody has scrolled down to `from` and let go. */
  const run = (from: number, seconds: number) => {
    const o = new Onward();
    o.scrolled(true);
    let y = from;
    const out: { t: number; y: number; i: number; p: number; share: number | null; next: number | null; on: boolean }[] = [];
    for (let n = 1; n <= seconds * HZ; n++) {
      y = o.step(1 / HZ, y, stops, V, END, true) ?? y;
      out.push({ t: n / HZ, y, ...whereAt(y, stops), share: o.due?.share ?? null, next: o.due?.next ?? null, on: o.on });
    }
    return out;
  };
  const standing = (path: ReturnType<typeof run>, i: number) => path.filter((f) => f.i === i && f.p === 0 && f.share !== null).length / HZ;

  it('does nothing until somebody has scrolled down and stopped', () => {
    const o = new Onward();
    expect(o.step(10, stops[0].at, stops, V, END, true)).toBeNull();
    expect(o.due).toBeNull();
    o.scrolled(false);
    expect(o.on).toBe(false);
  });
  it('waits, and then carries on', () => {
    const path = run(stops[1].at + stops[1].head, WAIT + 0.5);
    for (const f of path.filter((f) => f.t < WAIT - 0.05)) expect(f.y).toBe(stops[1].at + stops[1].head);
    expect(path.at(-1)!.p).toBeGreaterThan(0);
    expect(path[HZ - 1].share).toBeCloseTo(1 / WAIT, 1);
    expect(path[HZ - 1].next).toBe(2);
  });
  it('starts the wait again with every scroll', () => {
    const o = new Onward();
    for (let n = 0; n < 5; n++) {
      o.scrolled(true);
      expect(o.step(1 / HZ, stops[1].at, stops, V, END, true)).toBeNull();
      expect(o.due).toBeNull();
      for (let k = 0; k < HZ * 1.5; k++) expect(o.step(1 / HZ, stops[1].at, stops, V, END, true)).toBeNull();
    }
    expect(o.due!.share).toBeLessThan(0.8);
  });
  it('finishes a cut that was stopped in, sooner the less there is of it', () => {
    const path = run(leaves(stops[0]) + stops[0].cut * 0.6, 6);
    expect(path.find((f) => f.i === 1)!.t).toBeCloseTo(WAIT + CROSS * 0.4, 1);
    path.slice(1).forEach((f, n) => expect(f.y).toBeGreaterThanOrEqual(path[n].y));
  });
  it('gives every poster its time, a tall one more, and never goes back', () => {
    const path = run(stops[0].at + 50, 60);
    for (const i of [1, 2, 4]) expect(standing(path, i)).toBeCloseTo(STAND, 1);
    expect(standing(path, 3)).toBeGreaterThan(STAND * 1.5);
    path.slice(1).forEach((f, n) => expect(f.y).toBeGreaterThanOrEqual(path[n].y));
  });
  it('shows the foot of a tall one before it leaves it', () => {
    const path = run(stops[0].at + 50, 60).filter((f) => f.i === 3 && f.share !== null);
    expect(path.filter((f) => f.y >= foots(stops[3]) - 1).length / HZ).toBeGreaterThan(1.5);
    expect(path.filter((f) => f.y <= stops[3].at + stops[3].head).length / HZ).toBeGreaterThan(1.5);
  });
  it('ends at the doors, and stays there', () => {
    const path = run(stops[last].at, 20);
    expect(path.at(-1)).toMatchObject({ y: END, on: false, share: null });
  });
  it("does not start a poster's time before it is all there", () => {
    const o = new Onward();
    o.scrolled(true);
    let y = leaves(stops[0]) + stops[0].cut * 0.9;
    for (let n = 0; n < HZ * 4; n++) y = o.step(1 / HZ, y, stops, V, END, false) ?? y;
    expect([y, o.due]).toEqual([stops[1].at, { next: 2, share: 0 }]);
  });
  it('leaves the reader alone above the wall, past the end of it and with the cuts off', () => {
    for (const [y, s] of [[100, stops], [foots(stops[last]) + 40, stops], [500, []]] as const) {
      const o = new Onward();
      o.scrolled(true);
      expect(o.step(WAIT + 1, y, s, V, END, true)).toBeNull();
      expect(o.on).toBe(false);
    }
  });
});
