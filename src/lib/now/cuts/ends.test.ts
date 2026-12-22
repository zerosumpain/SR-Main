// The last six cuts draw a good deal over both posters. Here that drawing is
// run from end to end on the marks the real paintings give, at both layouts.
import { describe, expect, it } from 'vitest';
import type { Ctx, Moment, Painting, Size } from '../clock';
import { shifted } from '../clock';
import { DIALS, dial } from '../dials';
import { body } from '../heart';
import { PAINTS, ROLES, type Palette } from '../palette';
import { sky, type SkyData } from '../sky';
import { tape } from '../tape';
import { valley as hills } from '../valley';
import { walk as track } from '../walk';
import type { Cut, Mark, Scene } from './cut';
import { me } from './me';
import { meHow } from './me-how';
import { released } from './released';
import { valley } from './valley';
import { laid, roadAt, roadLong, rowsOf, window } from './window';

const colours = Object.fromEntries([...ROLES, ...PAINTS].map((n, i) => [n, `rgb(${i}, 2, 3)`])) as Palette;
/** Refuses anything that is not a number, and any radius below nought. */
const ctx = new Proxy({} as Record<string, unknown>, {
  get: (own, key: string) =>
    key in own ? own[key] : (...args: unknown[]) => {
      for (const a of args.flat()) if (typeof a === 'number' && !Number.isFinite(a)) throw new Error(`${key} was given ${a}`);
      if ((key === 'arc' && (args[2] as number) < 0) || (key === 'roundRect' && (args as number[]).slice(2).some((v) => v < 0))) throw new Error(`${key} was given ${args.join()}`);
    },
}) as unknown as Ctx;

function markOf<D, L>(p: Painting<D, L>, data: D, size: Size, small: boolean, x = 0, y = 0): Mark {
  const lay = p.lay ? p.lay(size, data, null, { small, colours }) : (null as L);
  return shifted(p.mark!(size, lay, data, { small, dark: true }), x, y);
}
function all(cut: Cut, scene: Scene) {
  for (let p = 0.005; p < 1; p += 0.015) cut.look(p, scene).over?.(ctx, { from: colours, to: colours });
}
const point: Mark = { x: 300, y: 300, w: 0, h: 0 };

describe.each([[1366, 720, false], [390, 796, true]] as const)('the last cuts at %i by %i', (w, h, small) => {
  const view = { w, h };
  const scene = (from: Mark, to: Mark | null, marks: Record<string, Mark> = {}): Scene => ({ view, small, dark: true, from, to, marks });
  const town = (sun: number | null) => markOf(sky, { weather: 'clear', wind: 9, from: 270, sun, dark: false } as SkyData, view, small);
  const dials = Object.fromEntries(DIALS.map((k, i) => [k, markOf(dial, k === 'poll' ? { kind: k, next: null } : k === 'every' ? { kind: k, ms: 300_000 } : { kind: k }, { w: 60, h: 60 }, small, small ? 20 : 40 + i * 300, small ? 200 + i * 90 : 200)]));

  it('tear today off the town, whatever was released', () => {
    for (const count of [0, 1, 400]) for (const sun of [null, -30, 5]) {
      const days = Array.from({ length: 28 }, (_, i) => ({ date: `2026-12-${i + 1}`, count: i === 27 ? count : i % 3 }));
      all(released, scene(point, town(sun), { tear: { x: 0, y: h * 0.6, w, h: 10 }, holes: markOf(tape, days, { w: w - 80, h: 210 }, small, 40, h * 0.7) }));
    }
    all(released, scene(point, null));
  });
  it('lay the road on the rows of the walk, without a break', () => {
    const to = markOf(track, 1781, { w, h: 600 }, small, 0, small ? 420 : 90);
    for (const t of [to, null]) {
      const rows = rowsOf(t, view, small);
      let was = roadAt(rows, w, 0);
      for (let s = 4; s < roadLong(rows, w); s += 4) {
        const at = roadAt(rows, w, s);
        expect(Math.hypot(at.x - was.x, at.y - was.y)).toBeLessThan(4.2);
        was = at;
      }
      // Up to the top, and every row of the walk that shows has the road along it.
      expect(rows.ys.at(-1)! - rows.pitch / 2).toBeLessThanOrEqual(0);
      for (const [[, y]] of t?.lines ?? []) if (y < h) expect(rows.ys.some((v) => Math.abs(v - y) < 0.01)).toBe(true);
      expect(JSON.stringify(laid(rows, view, 5000))).not.toMatch(/null/);
      for (const sun of [-30, 5]) all(window, scene(town(sun), t));
    }
  });
  it('carry the heart to the sun or the dials, with a reading or without, on any number of steps', () => {
    for (const bpm of [null, 64]) for (const steps of [null, 0, 90, 3022, 90_000]) {
      const heart = markOf(body, { bpm, steps }, { w: 600, h: 600 }, small, small ? -100 : 380, 40);
      for (const day of [1, 60, 3963]) all(me, scene(heart, markOf(hills, { day, generation: 28, invented: 2, places: 3 }, view, small)));
      all(me, scene(heart, null));
      all(meHow, scene(heart, dials.poll, dials));
      all(meHow, scene(heart, null));
    }
  });
  it('let dusk rise from any number of hills', () => {
    for (const generation of [null, 0, 1, 2, 28]) all(valley, scene(markOf(hills, { day: 3963, generation, invented: 2, places: 3 }, view, small), dials.poll, dials));
    all(valley, scene(point, null));
  });
});
