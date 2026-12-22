import { describe, expect, it } from 'vitest';
import { landed, shiftsFor } from './found';
import { Glide, limits, wantedAt } from './glide';
import { boxesFor, foots, holdsFrom, holdsTo, landing, layStops, leaves, placeAt, plainPlace, plainY, showInside, SLOW, STEADY, topOf, topPlace, whereAt, yOf, type Stop } from './tracks';

const V = 720;
const BAR = 48;
/** The wall as it is at 1366x768, with 300px of something above it. */
const HEIGHTS = [728, 784, 748, 787, 822, 771, 791, 841, 806, 760, 720, 1369, 987, 720, 720, 742, 1699];
describe.each([['the usual pace', STEADY], ["the front page's own", SLOW]])('at %s', (_name, pace) => {
  const slow = pace === SLOW;
  // The slow page is three times as long, so it is walked in longer strides.
  const coarse = slow ? 3 : 1;
  const lay = (heights: number[]) => layStops(300, V, heights, HEIGHTS.map((_, i) => (i % 5 ? 1 : 1.1)), pace);
  const stops = lay(HEIGHTS);
  const last = stops.length - 1;
  const END = foots(stops[last]) + 200;
  const each = (step: number, f: (y: number) => void) => {
    for (let y = stops[0].at; y < END; y += step * coarse) f(y);
  };

  describe('where the page is', () => {
    it('stands, scrolls through, rests, cuts, and is then on the next one', () => {
      const s = stops[1];
      const at = (y: number) => whereAt(y, stops);
      expect(at(0)).toEqual({ i: 0, p: 0 });
      for (const y of [s.at, s.at + s.head, foots(s), leaves(s)]) expect(at(y)).toEqual({ i: 1, p: 0 });
      expect(at(leaves(s) + s.cut / 2)).toEqual({ i: 1, p: 0.5 });
      expect(at(leaves(s) + s.cut)).toEqual({ i: 2, p: 0 });
      expect(at(END)).toEqual({ i: last, p: 0 });
      expect(whereAt(50, [])).toEqual({ i: 0, p: 0 });
    });
    it('leaves every poster alone for a while, a tall one at both ends', () => {
      stops.slice(1, -1).forEach((s) => expect([s.head, s.foot]).toEqual([pace.head * V, pace.foot * V]));
      // One long scroll of the hand, or two: about eleven clicks of a wheel, and no more than twelve on a big screen, or twice that.
      const turns = slow ? 2 : 1;
      expect((pace.head + pace.foot) * V).toBeGreaterThanOrEqual(1000 * turns);
      const big = layStops(0, 1400, [1400, 1400, 1400], [1, 1, 1], pace);
      expect(big[1].head + big[1].foot).toBeLessThanOrEqual(1200 * turns);
      expect(leaves(big[0])).toBeLessThanOrEqual(400);
    });
    it('is not too long a page', () => {
      expect((foots(stops[last]) - stops[0].at) / 768).toBeLessThan(slow ? 125 : 50);
    });
    it('lands softly: one speed, then slower and slower, and all there at the end', () => {
      const at = Array.from({ length: 101 }, (_, i) => landing(i / 100));
      const moves = at.slice(1).map((v, i) => v - at[i]);
      expect([at[0], at[100]]).toEqual([0, 1]);
      moves.slice(1).forEach((m, i) => expect(m).toBeLessThanOrEqual(moves[i] + 1e-9));
      expect(moves[99] / moves[0]).toBeCloseTo(0.25, 1);
    });
    it('keeps a place through a change of shape', () => {
      // A cut counts as not begun, or as over, within a five hundredth of its ends.
      const near = 0.002 * Math.max(...stops.map((s) => s.cut)) + 1;
      each(13, (y) => expect(Math.abs(yOf(placeAt(y, stops)!, stops) - y)).toBeLessThan(near));
      const wider = layStops(800, 900, HEIGHTS.map((h) => h * 1.25), HEIGHTS.map(() => 1), pace);
      each(97, (y) => {
        const [a, b] = [whereAt(y, stops), whereAt(yOf(placeAt(y, stops)!, wider), wider)];
        expect(b.i).toBe(a.i);
        expect(b.p).toBeCloseTo(a.p, 2);
      });
    });
    it('keeps the same line in front of somebody when their poster grows', () => {
      // "As a table", pressed anywhere in the rest at the foot.
      const grown = lay(HEIGHTS.map((h, i) => (i === 2 ? h + 957 : h)));
      const s = stops[2];
      for (const y of [s.at, s.at + 60, foots(s), foots(s) + 60, leaves(s)]) {
        const to = yOf(placeAt(y, stops)!, grown);
        expect(topOf(2, to, grown)).toBeCloseTo(topOf(2, y, stops), 0);
        expect(whereAt(to, grown)).toEqual({ i: 2, p: 0 });
        // And shut again.
        expect(topOf(2, yOf(placeAt(to, grown)!, stops), stops)).toBeCloseTo(topOf(2, y, stops), 0);
      }
    });
    it('leaves what is above the first poster alone', () => {
      expect(placeAt(40, stops)).toBeNull();
      expect(plainPlace(40, [100, 800], V)).toBeNull();
    });
    it('changes to the plain page and back on the same poster', () => {
      const tops = HEIGHTS.map((_, i) => 300 + HEIGHTS.slice(0, i).reduce((a, h) => a + h, 0));
      const mid = (p: number) => leaves(stops[3]) + p * stops[3].cut;
      expect(plainY(placeAt(mid(0.4), stops)!, tops)).toBe(tops[3] + stops[3].over);
      expect(plainY(placeAt(mid(0.6), stops)!, tops)).toBe(tops[4]);
      expect(topOf(11, yOf(plainPlace(tops[11] + 400, tops, V)!, stops), stops)).toBe(-400);
      // Its top is not up to the bar yet, but it has most of the window.
      expect(yOf(plainPlace(tops[4] - 100, tops, V)!, stops)).toBe(stops[4].at);
      expect(yOf(topPlace(4), stops)).toBe(stops[4].at);
    });
  });

  describe('the layout', () => {
    /** Where CSS puts the top of each poster, by the rules in Posters.svelte. */
    const laid = (y: number) => {
      let start = stops[0].at;
      return boxesFor(stops, V).map((b, i) => {
        const tall = HEIGHTS[i];
        const hold = tall + b.before;
        const all = hold + b.after;
        const stick = (natural: number, pin: number, room: number) => Math.min(Math.max(natural, pin), natural + room);
        const holdTop = stick(start - y, -stops[i].over - b.before, b.after);
        const top = stick(holdTop, 0, b.before);
        const it = { top, at: start + b.mark, b };
        start += all + b.pull;
        return it;
      });
    };
    it('puts every poster where the sums say it is', () => {
      each(41, (y) =>
        laid(y).forEach(({ top, at, b }, i) => {
          expect(top).toBeCloseTo(topOf(i, y, stops), 5);
          expect(at).toBeCloseTo(stops[i].at, 5);
          expect(Math.min(b.before, b.after, b.mark)).toBeGreaterThanOrEqual(0);
        }),
      );
    });
    it('ends with the last poster', () => {
      const b = boxesFor(stops, V);
      expect(b[last].after).toBe(0);
      stops.forEach((_, i) => expect(holdsTo(i, stops)).toBeLessThanOrEqual(foots(stops[last])));
    });
    it('never uncovers the wall, however late the script is: what is on the screen stays there by itself', () => {
      // Three windows of scrolling with nothing drawn: 700 ms at 3,000 px a second.
      each(23, (y) => {
        const { i, p } = whereAt(y, stops);
        for (const late of [-3 * V, -1.5 * V, -300, 300, 1.5 * V, 3 * V]) {
          const to = Math.min(Math.max(y + late, stops[0].at), foots(stops[last]));
          const covers = (j: number) => topOf(j, to, stops) <= 0 && topOf(j, to, stops) + HEIGHTS[j] >= V;
          expect(covers(i)).toBe(true);
          if (p) expect(covers(i + 1)).toBe(true);
        }
      });
    });
  });

  describe('the glide', () => {
    const s = stops[4];
    const run = (scroll: (t: number) => number, seconds: number, hz = 60, from = scroll(0)) => {
      const g = new Glide(pace);
      g.jump(wantedAt(from, stops));
      const out: { t: number; y: number; at: number; want: number }[] = [];
      for (let n = 1; n <= seconds * hz; n++) {
        const y = scroll(n / hz);
        g.step(wantedAt(y, stops), limits(y, stops), 1 / hz);
        out.push({ t: n / hz, y, at: g.at, want: wantedAt(y, stops) });
      }
      return out;
    };
    it('makes one movement of a notch, soon done, and arrives exactly', () => {
      for (const way of [1, -1]) {
        const from = leaves(s) + s.cut * 0.4;
        const path = run((t) => from + (t > 0 ? way * 100 : 0), 1, 60, from);
        const far = path.at(-1)!.want - wantedAt(from, stops);
        const done = path.map((f) => (f.at - wantedAt(from, stops)) / far);
        const moves = done.map((d, i) => d - (done[i - 1] ?? 0));
        expect(Math.max(...moves)).toBeLessThan(slow ? 0.08 : 0.13);
        expect(Math.min(...moves)).toBeGreaterThanOrEqual(0);
        expect(Math.max(...done)).toBeLessThanOrEqual(1);
        expect(path.find((_, i) => done[i] > 0.95)!.t).toBeGreaterThan(slow ? 0.4 : 0.22);
        expect(path.find((_, i) => done[i] > 0.98)!.t).toBeLessThan(slow ? 0.75 : 0.42);
        expect(path.at(-1)!.at).toBe(path.at(-1)!.want);
      }
    });
    it('is the same at any frame rate', () => {
      const y = (t: number) => leaves(s) + 100 * Math.floor(t / 0.12);
      const [a, b] = [run(y, 1.2, 60), run(y, 1.2, 120)];
      a.forEach((f, i) => expect(f.at).toBeCloseTo(b[i * 2 + 1].at, 1));
    });
    it('does not stop between the notches of a wheel that is being turned', () => {
      for (const gap of [0.06, 0.12, 0.2]) {
        const path = run((t) => leaves(s) + 40 + 100 * Math.floor(t / gap), Math.min(1.4, gap * 7)).filter((f) => f.t > Math.max(gap * 1.5, 0.22) && f.want < 4.97);
        const moves = path.slice(1).map((f, i) => f.at - path[i].at);
        const mean = moves.reduce((a, m) => a + m, 0) / moves.length;
        expect(Math.min(...moves)).toBeGreaterThan(mean * 0.4);
        expect(Math.max(...moves)).toBeLessThan(mean * 1.8);
      }
    });
    it('turns round without going on, and without going past', () => {
      const from = leaves(s);
      const path = run((t) => from + (t < 0.3 ? 2000 * t : 600 - 2000 * (t - 0.3)), 0.6);
      path.slice(1).forEach((f, i) => {
        if (path[i].at > f.want) expect(f.at).toBeLessThanOrEqual(path[i].at);
        else expect(f.at).toBeLessThanOrEqual(f.want + 1e-9);
      });
    });
    it('never has a poster moving off with its opening half drawn, however hard the flick', () => {
      for (const speed of [600, 2500, 6000, 20_000]) for (const way of [1, -1]) {
        const from = way > 0 ? stops[0].at : foots(stops[last]);
        for (const { y, at } of run((t) => Math.min(Math.max(from + way * speed * t, stops[0].at), foots(stops[last])), Math.min(12, 24_000 / speed))) {
          const [i, p] = [Math.floor(at), at % 1];
          if (!p) continue;
          expect(topOf(i, y, stops)).toBeCloseTo(-stops[i].over, 0);
          expect(topOf(i + 1, y, stops)).toBeCloseTo(0, 0);
        }
      }
    });
    it('is never far from where the scroll is, and always between its limits', () => {
      each(7, (y) => {
        const [least, most] = limits(y, stops);
        const want = wantedAt(y, stops);
        expect(least).toBeLessThanOrEqual(want + 1e-9);
        expect(most).toBeGreaterThanOrEqual(want - 1e-9);
        expect(most - least).toBeLessThan(2.6);
      });
    });
    it('shows a hard flick through a cut as a movement, not a jump', () => {
      const path = run((t) => leaves(s) + Math.min(s.cut + 60, 5000 * t), 1);
      expect(path.filter((f) => f.at % 1 > 0.03 && f.at % 1 < 0.97).length).toBeGreaterThan(10);
    });
  });

  describe('posters out of sight', () => {
    const states = stops.flatMap((s, i) => [{ a: i, b: i, ys: [s.at, s.at + s.head, foots(s), leaves(s)] }, ...(s.cut ? [{ a: i, b: i + 1, ys: [leaves(s) + 5, leaves(s) + s.cut - 5] }] : [])]);
    it('are all outside the window, one after another with room between', () => {
      for (const { a, b, ys } of states) {
        const shift = shiftsFor(a, b, stops, V, BAR);
        for (const y of ys) {
          const top = stops.map((_, j) => topOf(j, y, stops) + shift[j]);
          top.forEach((t, j) => {
            if (j < a) expect(t + HEIGHTS[j]).toBeLessThan(-BAR);
            else if (j > b) expect(t).toBeGreaterThanOrEqual(V);
            else expect(shift[j]).toBe(0);
            if (j && j !== b) expect(t).toBeGreaterThanOrEqual(top[j - 1] + HEIGHTS[j - 1] + 30);
          });
        }
      }
    });
    it('are found on the right poster, wherever in it and from wherever', () => {
      const most = foots(stops[last]) + 100;
      for (const from of stops.flatMap((s) => [s.at, foots(s) + s.foot / 2]))
        stops.forEach((s, j) => {
          const { i } = whereAt(from, stops);
          if (i === j) return;
          const shift = shiftsFor(i, i, stops, V, BAR);
          for (const inside of [5, 200, HEIGHTS[j] / 2, HEIGHTS[j] - 5]) {
            const to = from + BAR + topOf(j, from, stops) + shift[j] + inside - (V + BAR) / 2;
            expect(to).toBeGreaterThan(0);
            expect(to).toBeLessThan(most + V);
            expect(landed(from, to, stops, V, BAR, V + BAR)).toBe(showInside(s, inside, V));
          }
        });
    });
    it('are left alone when it was further down the same one', () => {
      const s = stops[11];
      expect(landed(s.at, s.at + 400, stops, V, BAR, V + BAR)).toBeNull();
      // Its foot: having it in the middle takes the browser on into the rest, where it is still all there.
      const to = s.at + s.head + BAR + 1360 - (V + BAR) / 2;
      expect(whereAt(to, stops)).toEqual({ i: 11, p: 0 });
      expect(landed(s.at + s.head, to, stops, V, BAR, V + BAR)).toBeNull();
    });
  });
});
