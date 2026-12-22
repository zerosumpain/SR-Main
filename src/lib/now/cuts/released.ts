/**
 * Today's releases to the weather. The poster is torn along the edge its tape
 * was already torn along: the sheet with the letters is ripped off upwards,
 * starting at the left. The tape stays behind, and its ragged top settles into
 * the line of the rooftops, its holes into the windows. Then the paper goes
 * dark, and it is the town.
 */
import { mix } from '../brush';
import { TORN } from '../tape';
import { clamp, lerp, middle, polys, smooth, span, type Cut, type Pt } from './cut';

/** The tape is a drawing from here on, and may change its shape. */
const DRAWN = 0.12;

export const released: Cut = {
  top: 'this',
  at: [0.5, 0.6],
  words: { out: [0, 0.12] },
  look: (p, { from, to, marks, view, small }) => {
    const { w, h } = view;
    const edge = marks.tear ?? { x: 0, y: clamp(from.y + from.h, h * 0.3, h * 0.8), w, h: 10 };
    const seam = TORN.map(([X, Y]): Pt => [(X / 100) * w, edge.y + (Y / 100) * edge.h]);
    const seamAt = (X: number) => heightAt(seam, X);

    // The sheet hangs on by its right hand end while the rip gets there, and then it is off.
    const turn = (small ? 0.34 : 0.17) * smooth(span(p, 0.03, 0.62));
    const up = (edge.y + 60) * span(p, 0.16, 0.92) ** 1.5;
    const pivot = { x: w + 20, y: edge.y };
    const [cos, sin] = [Math.cos(turn), Math.sin(turn)];
    const lifted = ([X, Y]: Pt): Pt => [pivot.x + (X - pivot.x) * cos - (Y - pivot.y) * sin, pivot.y + (X - pivot.x) * sin + (Y - pivot.y) * cos - up];
    const rip = seam.map(lifted);
    const high = Math.max(...rip.map(([, y]) => y)) > 0;
    const sheet: Pt[] = [[0, Math.min(-10, rip[0][1])], [w, -10], [w, rip[rip.length - 1][1]], ...[...rip].reverse(), [0, rip[0][1]]];

    // The tape, every few pixels along. It settles from the left as well.
    const [roofs, front] = to?.lines ?? [];
    const settled = (X: number) => smooth(span(p, DRAWN + 0.14 * (X / w), 0.56 + 0.14 * (X / w)));
    const top: Pt[] = (roofs ?? seam).map(([X, Y]): Pt => [X, lerp(seamAt(X), roofs ? Y : h + 30, settled(X))]);
    const lowest = Math.max(...top.map(([, y]) => y));
    // Its own edge until it is drawn. After that the poster only has to go away somewhere behind the drawing.
    const foot = p < DRAWN ? null : Math.max(lowest, lerp(edge.y + edge.h, h + 4, span(p, DRAWN, 0.86)));
    const rest: Pt[] = foot === null ? [...seam, [w, h + 200], [0, h + 200]] : [[0, foot], [w, foot], [w, h + 200], [0, h + 200]];

    const home = marks.top ? middle(marks.top) : { x: w / 2, y: edge.y / 2 };
    const [X, Y] = lifted([home.x, home.y]);
    const leave = 1 - span(p, 0.84, 0.96);
    return {
      clip: polys([...(high ? [sheet] : []), ...(foot === null || foot < h ? [rest] : [])]),
      parts: { top: { transform: `translate(${(X - home.x).toFixed(1)}px, ${(Y - home.y).toFixed(1)}px) rotate(${((turn * 180) / Math.PI).toFixed(3)}deg)` } },
      over: (x, c) => {
        // The white inside of the paper, all along the rip.
        const core = 7 * span(p, 0.03, 0.12);
        if (high && core) {
          x.fillStyle = c.from.paper;
          x.beginPath();
          rip.forEach(([a, b], i) => (i ? x.lineTo(a, b) : x.moveTo(a, b)));
          [...rip].reverse().forEach(([a, b], i) => x.lineTo(a, b + core * (i % 2 ? 1.3 : 0.6)));
          x.fill();
        }
        if (!leave) return;
        x.globalAlpha = Math.min(leave, span(p, 0.03, DRAWN - 0.01));
        const sheetOf = (line: readonly Pt[], colour: string, foot = h) => {
          x.fillStyle = colour;
          x.beginPath();
          x.moveTo(0, foot);
          for (const [a, b] of line) x.lineTo(a, b);
          x.lineTo(w, foot);
          x.fill();
        };
        const dusk = span(p, 0.4, 0.74);
        sheetOf(top, roofs ? mix(c.from.paper, mix(c.from.ink, c.to.ground, 0.4), dusk) : c.from.paper);
        // The front row of houses is on the same sheet, and is seen as it gets darker than the back one.
        if (front && dusk) sheetOf(front.map(([a, b]): Pt => [a, lerp(seamAt(a) + 60, b, settled(a))]), mix(c.from.paper, c.from.ink, dusk));
        x.fillStyle = c.from.orange;
        x.beginPath();
        const panes = to?.spots ?? [];
        const holes = marks.holes?.spots ?? [];
        holes.forEach((o, i) => {
          const a = middle(o);
          const q = settled(clamp(a.x, 0, w));
          const pane = panes[Math.floor(((i + 0.5) / holes.length) * panes.length)];
          const b = pane ? middle(pane) : { x: a.x, y: a.y + h - edge.y };
          // Round, and then square.
          const [u, v] = [lerp(o.w, pane?.w ?? o.w, q) / 2, lerp(o.h, pane?.h ?? o.h, q) / 2];
          x.roundRect(lerp(a.x, b.x, q) - u, lerp(a.y, b.y, q) - v, u * 2, v * 2, Math.min(u, v) * (1 - span(q, 0.5, 1)));
        });
        x.fill();
        x.globalAlpha = 1;
      },
    };
  },
};

/** How high a line is at a place along it. Its points go from left to right. */
function heightAt(line: readonly Pt[], X: number): number {
  let [lo, hi] = [0, line.length - 1];
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (line[mid][0] <= X) lo = mid;
    else hi = mid;
  }
  return lerp(line[lo][1], line[hi][1], span(X, line[lo][0], line[hi][0]));
}
