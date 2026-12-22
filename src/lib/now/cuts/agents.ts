/**
 * The agents to the lines they wrote. The spiral turns like a pinwheel and
 * comes apart along its own arms, from the hub out, with the sky between the
 * blades. Its one orange arm comes loose, uncoils, and lands under the printer
 * as the strip the lines are printed on.
 */
import { rimOf, spiralTurn, twistAt } from '../spiral';
import { LANDED } from '../sea';
import { mix } from '../brush';
import { edgeOf } from './lines';
import { lerp, middle, polys, reach, smooth, span, type Cut, type Pt } from './cut';

const BLADES = 8;
/** How far round it goes on the way, in turns. */
const SPIN = 0.16;
/** The edge starts this much later than the hub, as a part of the cut. */
const LAG = 0.26;
/** Against how far out the blades reach. */
const THIN = 0.024;
/** The last blade has gone when the words come. */
const SWEPT = 0.9;
/** Where along a blade its outline has a point, as parts of the way out. Closer together where it bends most. */
const STEPS = Array.from({ length: 21 }, (_, i) => (i / 20) ** 1.2);

export const agents: Cut = {
  top: 'next',
  at: [0.7, 0.5],
  words: { out: [0, 0.18] },
  look: (p, { from, marks, view }) => {
    const { x, y } = middle(from);
    const r = Math.max(60, rimOf(from.w ? from : { w: view.w * 0.9, h: view.h * 0.9 }));
    const far = reach(x, y, view) + 30;
    // How wound up the blades are. Round a very small spiral they would be hair.
    const coil = Math.max(r, far / 3);
    const spin = SPIN * Math.PI * 2 * smooth(p);
    const each = (Math.PI * 2) / BLADES;
    const hub = r * 0.03 * (1 - span(p, 0.5, 0.7));
    /** How open it is, of what there is to open, `f` of the way out. A blade does not end as a hair: it is gone once it is this thin. */
    const wide = (f: number) => {
      const open = span(p, 0.02 + f * LAG, SWEPT - LAG + f * LAG);
      return open > 0.4 && (1 - open) * each * lerp(hub, far, f) < THIN * far ? 1.02 : open;
    };
    const slits = Array.from({ length: BLADES }, (_, k): Pt[] => {
      const edge = (way: 1 | -1): Pt[] =>
        STEPS.map((f) => {
          const out = lerp(hub, far, f);
          const a = k * each + spin + twistAt(out / coil) + (way * wide(f) * each) / 2;
          return [x + Math.cos(a) * out, y + Math.sin(a) * out] as const;
        });
      return [...edge(-1), ...edge(1).reverse()];
    });
    const strip = marks.strip?.h ? marks.strip : null;
    return {
      clip: p > 0.985 ? 'all' : polys(slits),
      parts: { spiral: { transform: `rotate(${((spin * 180) / Math.PI).toFixed(2)}deg)` } },
      over: (c, { from: old, to }) => {
        const there = 1 - span(p, LANDED, LANDED + 0.1);
        if (there <= 0 || !from.lines) return;
        const turn = spiralTurn(performance.now()) + spin;
        const [co, si] = [Math.cos(turn), Math.sin(turn)];
        const arm = from.lines[0].map(([X, Y]): Pt => [x + (X - x) * co - (Y - y) * si, y + (X - x) * si + (Y - y) * co]);
        const loose = smooth(span(p, 0.06, LANDED - 0.04));
        // With no strip to land on it falls out of the window.
        const top: Pt = strip ? [strip.x + strip.w / 2, strip.y + 14] : [x, view.h + 40];
        const line = uncoiled(arm, loose, top, Math.max(200, view.h - top[1] + 60));
        // It comes to hang in the current as the real one does.
        const hang = strip ? edgeOf(strip, 0) : null;
        const sway = smooth(span(p, 0.5, LANDED));
        c.globalAlpha = there;
        c.strokeStyle = mix(old.mark, to.orange, span(p, 0.1, 0.5));
        c.lineWidth = lerp(Math.min(4, r / 90), strip?.w ?? 40, smooth(span(p, 0.12, LANDED - 0.04)));
        c.lineJoin = 'round';
        c.beginPath();
        line.forEach(([X, Y], i) => {
          const at = X + (hang && strip ? (hang(Y) - strip.x) * sway : 0);
          if (i) c.lineTo(at, Y);
          else c.moveTo(at, Y);
        });
        c.stroke();
        c.globalAlpha = 1;
      },
    };
  },
};

/**
 * A curl on its way to hanging straight down from `top`. Each bit of it turns by
 * itself from the way it went to straight down, so it unrolls and is never
 * squashed.
 */
export function uncoiled(curl: readonly Pt[], t: number, top: Pt, long: number): Pt[] {
  const n = curl.length - 1;
  let was = 0;
  const bits = Array.from({ length: n }, (_, i) => {
    const [dx, dy] = [curl[i + 1][0] - curl[i][0], curl[i + 1][1] - curl[i][1]];
    let a = Math.atan2(dy, dx);
    if (i) a += Math.round((was - a) / (Math.PI * 2)) * Math.PI * 2;
    was = a;
    return { a, d: Math.hypot(dx, dy) };
  });
  // Down is the same way every time round. The nearest to the way its middle goes is the shortest way there.
  const down = Math.PI / 2 + Math.round((bits[n >> 1].a - Math.PI / 2) / (Math.PI * 2)) * Math.PI * 2;
  const out: Pt[] = [[lerp(curl[0][0], top[0], t), lerp(curl[0][1], top[1], t)]];
  for (const { a, d } of bits) {
    const [X, Y] = out[out.length - 1];
    const way = lerp(a, down, t);
    const step = lerp(d, long / n, t);
    out.push([X + Math.cos(way) * step, Y + Math.sin(way) * step]);
  }
  return out;
}
