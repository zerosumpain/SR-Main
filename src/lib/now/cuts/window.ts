/**
 * The window to the walk. The road at the foot of the town goes on: out at the
 * side of the window, round, and back along the row above, again and again,
 * with the bus that lays it in front. What it leaves behind is the next poster,
 * row by row, on the rows the walk itself is folded into. The rows lie apart
 * and round at their ends to begin with, with the sky in between, and close up
 * behind the bus. The town goes under a house at a time ($lib/now/sky).
 */
import { mix } from '../brush';
import { box, lerp, polys, smooth, span, type Cut, type Mark, type Pt } from './cut';

/** Half of the road, against how far apart the rows are. */
const HALF = 0.37;
/** The bus has gone out at the top, and its road after it. */
const GONE = 0.93;
/** How far behind the bus the rows have closed up, in rows. Until then there is sky between them, so the edge is a road and not a level line. */
const SHUT = 1.8;

export interface Rows {
  /** The middle of each row, from the bottom one up, until the view is covered. */
  ys: number[];
  pitch: number;
  /** Which way the bottom one goes: 1 is to the right. */
  way: 1 | -1;
}
/** The rows of the walk, and as many more like them as it takes to get to the top. */
export function rowsOf(to: Mark | null, view: { w: number; h: number }, small: boolean): Rows {
  const track = to?.lines;
  const pitch = Math.max(24, track && track.length > 1 ? track[1][0][1] - track[0][0][1] : view.h / (small ? 14 : 12));
  const first = track && track.length > 1 ? track[0][0][1] : pitch / 2;
  // The lowest one that shows. The track bends to the right after its first row, and then from side to side.
  let k = Math.ceil((view.h + pitch / 2 - first) / pitch) - 1;
  if (track && track.length > 1) k = Math.min(k, track.length - 1);
  const ys: number[] = [];
  for (let y = first + k * pitch; y > -pitch / 2; y -= pitch) ys.push(y);
  return { ys, pitch, way: k % 2 ? 1 : -1 };
}

/** A place on the road, `s` along it: where, and which way it is going. The bends are half circles that just touch the side of the window. */
export function roadAt({ ys, pitch, way }: Rows, w: number, s: number): { x: number; y: number; a: number } {
  const { straight, bend, first } = lengths(pitch, w);
  // The first row comes in from outside, so it is longer by what the others give up to a bend.
  const t = s - first;
  const k = t < 0 ? 0 : Math.floor(t / (straight + bend)) + 1;
  const on = t < 0 ? s - pitch : (t % (straight + bend)) - bend;
  const go = (k % 2 ? -way : way) as 1 | -1;
  const y = (ys[0] ?? 0) - k * pitch;
  const side = (X: number) => (go > 0 ? X : w - X);
  if (on >= 0 || k === 0) return { x: side(pitch + on), y, a: go > 0 ? 0 : -Math.PI };
  // On its way up into row k, round the side the row before went to.
  const u = (on + bend) / bend;
  const turn = Math.PI / 2 - Math.PI * u;
  return { x: side(pitch - Math.cos(turn) * (pitch / 2)), y: y + pitch / 2 + Math.sin(turn) * (pitch / 2), a: go > 0 ? -Math.PI + Math.PI * u : -Math.PI * u };
}
const lengths = (pitch: number, w: number) => ({ straight: w - pitch * 2, bend: (Math.PI * pitch) / 2, first: w - pitch });
export const roadLong = (r: Rows, w: number): number => {
  const { straight, bend, first } = lengths(r.pitch, w);
  return first + (r.ys.length - 1) * (bend + straight) + r.pitch;
};

/** Always the same way round, because where two overlap the other way round is a hole. */
const wound = (l: Pt[]): Pt[] => (l.reduce((s, [ax, ay], i) => s + ax * l[(i + 1) % l.length][1] - l[(i + 1) % l.length][0] * ay, 0) < 0 ? l.reverse() : l);

/**
 * Everything the road has been over by `s`. As wide as the road just behind the
 * bus, and a whole row, corners and all, by the time the bus is two rows further
 * up.
 */
export function laid(r: Rows, view: { w: number; h: number }, s: number): Pt[][] {
  const { w, h } = view;
  const { ys, pitch, way } = r;
  if (s <= 0) return [];
  const { straight, bend, first } = lengths(pitch, w);
  const shut = straight * SHUT;
  const closed = (at: number) => smooth(span(s - at, straight * 0.4, shut));
  const half = (at: number) => lerp(pitch * HALF, pitch / 2 + 0.6, closed(at));
  const out: Pt[][] = [];
  let whole = h + 2;
  for (let k = 0; k < ys.length; k++) {
    const begins = k ? first + (k - 1) * (bend + straight) : 0;
    const on = s - begins;
    if (on <= 0) break;
    const side = (X: number) => ((k % 2 ? -way : way) > 0 ? X : w - X);
    const starts = begins + (k ? bend : 0);
    if (k && on > bend + shut + straight) whole = ys[k] - pitch / 2 - 0.6;
    if (k && s - begins < bend + shut + straight + 1) {
      // Round the side. Its outer edge goes on out into the corners as it closes.
      const cy = ys[k] + pitch / 2;
      const upTo = Math.min(1, on / bend);
      const round = (reach: (at: number) => number): Pt[] =>
        Array.from({ length: 13 }, (_, i) => {
          const u = (upTo * i) / 12;
          const a = Math.PI / 2 - Math.PI * u;
          const far = reach(begins + u * bend);
          return [side(Math.max(-2, pitch - Math.cos(a) * far)), Math.min(cy + pitch + 0.6, Math.max(cy - pitch - 0.6, cy + Math.sin(a) * far))];
        });
      out.push([...round((at) => pitch / 2 + lerp(pitch * HALF, pitch, closed(at))), ...round((at) => Math.max(0, pitch / 2 - half(at))).reverse()]);
    }
    if (s <= starts) continue;
    // From where the row begins to the bus, or to the far bend. The last one goes out at the side.
    const long = Math.min(s - starts, k ? (k === ys.length - 1 ? straight + pitch + 2 : straight) : first);
    const from = k ? pitch : 0;
    const n = 8;
    const edge = (up: 1 | -1): Pt[] =>
      Array.from({ length: n + 1 }, (_, i) => {
        const X = (long * i) / n;
        // Under the first row there is only the bottom of the window.
        return [side(from + X + (i ? (i === n ? 0.6 : 0) : -0.6)), up > 0 && !k ? h + 2 : ys[k] + up * half(starts + X)];
      });
    out.push([...edge(-1), ...edge(1).reverse()]);
  }
  // Rows that are finished are one block, with no seams in it.
  if (whole < h) out.push([[-2, whole], [w + 2, whole], [w + 2, h + 2], [-2, h + 2]]);
  return out.map(wound);
}

export const window: Cut = {
  top: 'next',
  at: [0.5, 0.95],
  words: { out: [0, 0.16] },
  look: (p, { from, to, view, small, dark }) => {
    const { w } = view;
    const rows = rowsOf(to, view, small);
    const { ys, pitch } = rows;
    /** How much of it is still road, behind the bus. */
    const tail = w * 0.9 + pitch * 2;
    const long = roadLong(rows, w);
    const { straight, bend, first } = lengths(pitch, w);
    /** Behind the bus everything is finished from here. */
    const behind = Math.max(tail, straight * SHUT + pitch);
    // Slowly through the town, and then it has the sky to itself.
    const head = lerp(pitch * 0.5, long + behind, span(p, 0.015, GONE) ** 1.4);
    const dashes = from.lines?.[2]?.[0]?.[1];
    // The highest row there is nothing more to happen to.
    const left = Math.floor((head - behind - first) / (straight + bend));
    return {
      clip: p > GONE ? 'all' : polys(laid(rows, view, head - pitch)),
      clear: p > GONE ? 'all' : left >= 0 && ys[left] !== undefined ? box(0, ys[left] - pitch / 2, w, view.h) : 'nothing',
      over: (x, c) => {
        const back = Math.max(0, head - tail);
        // It comes out from under the back of the bus.
        const front = Math.max(back + 1, head - pitch * 0.9);
        const n = Math.ceil((front - back) / (pitch / 5));
        const spine = Array.from({ length: n + 1 }, (_, i) => roadAt(rows, w, lerp(back, front, i / n)));
        // As wide as the road at the bus, and gone at the other end, where it turns into the poster.
        const edge = (way: 1 | -1): Pt[] =>
          spine.map(({ x: X, y: Y, a }, i) => {
            const half = way * pitch * HALF * Math.min(1, (back > 0 ? i / n : 1) * 1.5);
            return [X - Math.sin(a) * half, Y + Math.cos(a) * half];
          });
        const line = (l: readonly Pt[]) => l.forEach(([X, Y], i) => (i ? x.lineTo(X, Y) : x.moveTo(X, Y)));
        const [near, off] = [edge(1), edge(-1)];
        // By day the next page is as black as the street, so on its way there the road goes the grey of the track, with a pale kerb.
        const grey = dark ? 0 : span(p, 0.02, 0.1);
        x.fillStyle = mix(c.from.ink, mix(c.to.ground, c.to.line, 0.8), grey);
        x.beginPath();
        line([...near, ...off.reverse()]);
        x.fill();
        if (grey) {
          x.strokeStyle = c.from.cream;
          x.globalAlpha = grey;
          x.lineWidth = small ? 1.5 : 2.5;
          // Not where there is no road left between them.
          const thin = back > 0 ? Math.ceil(n * 0.12) : 0;
          x.beginPath();
          line(near.slice(thin));
          line(off.slice(0, n + 1 - thin));
          x.stroke();
        }
        // The line down the middle starts as the one in the street.
        const settle = 1 - span(p, 0.015, 0.09);
        x.strokeStyle = c.from.cream;
        x.globalAlpha = 0.6;
        x.lineWidth = lerp(4, 2.5, settle);
        x.setLineDash([22, 24]);
        const cut = back > 0 ? Math.ceil(n * 0.25) : 0;
        x.lineDashOffset = lerp(back, front, cut / n);
        x.beginPath();
        for (const { x: X, y: Y } of spine.slice(cut)) x.lineTo(X, dashes !== undefined && Math.abs(Y - ys[0]) < 0.5 ? lerp(Y, dashes, settle) : Y);
        x.stroke();
        x.setLineDash([]);
        x.globalAlpha = 1;
        bus(x, roadAt(rows, w, head - pitch * 0.2), pitch, c.from);
      },
    };
  },
};

/** The one from the street (../sky), with its wheels always underneath. */
function bus(x: CanvasRenderingContext2D, at: { x: number; y: number; a: number }, pitch: number, c: { orange: string; paper: string; ink: string }): void {
  const long = pitch * 1.9;
  const tall = long * 0.36;
  x.save();
  x.translate(at.x, at.y);
  const left = Math.cos(at.a) < 0;
  x.rotate(left ? at.a + Math.PI : at.a);
  if (left) x.scale(-1, 1);
  x.translate(-long / 2, -tall / 2 - long * 0.03);
  x.fillStyle = c.orange;
  x.beginPath();
  x.roundRect(0, 0, long, tall, 5);
  x.fill();
  x.fillStyle = c.paper;
  for (let i = 0; i < 6; i++) x.fillRect(7 + (i * (long - 12)) / 6, tall * 0.16, (long - 12) / 6 - 4, tall * 0.4);
  for (const wheel of [0.2, 0.8]) {
    x.beginPath();
    x.arc(long * wheel, tall, long * 0.066, 0, 7);
    x.fill();
  }
  x.restore();
}
