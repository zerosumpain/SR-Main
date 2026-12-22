/**
 * The window to the walk. The road at the foot of the town goes on: out at the
 * side of the window, round, and back along the row above, again and again,
 * with the bus that lays it in front. What it leaves behind is the next poster,
 * row by row, on the rows the walk itself is folded into.
 */
import { lerp, polys, span, type Cut, type Mark, type Pt } from './cut';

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

/** Everything the road has been over by `s`. */
export function laid(r: Rows, view: { w: number; h: number }, s: number): Pt[][] {
  const { w, h } = view;
  const { ys, pitch, way } = r;
  if (s <= 0) return [];
  const { straight, bend, first } = lengths(pitch, w);
  const half = pitch / 2 + 0.6;
  const out: Pt[][] = [];
  let whole = h + 2;
  for (let k = 0; k < ys.length; k++) {
    const begins = k ? first + (k - 1) * (bend + straight) : 0;
    const on = s - begins;
    if (on <= 0) break;
    const go = k % 2 ? -way : way;
    const side = (X: number) => (go > 0 ? X : w - X);
    const row = (a: number, b: number, bottom = ys[k] + half): Pt[] => [[side(a), ys[k] - half], [side(b), ys[k] - half], [side(b), bottom], [side(a), bottom]];
    let squared = 0;
    if (k) {
      const round = Math.min(1, on / bend);
      // Its square corners fill in behind it.
      squared = span(on, bend, bend + straight * 0.6);
      const fat = lerp(pitch, pitch * 1.5, squared) + 0.6;
      const cy = ys[k] + pitch / 2;
      const fan: Pt[] = Array.from({ length: 15 }, (_, i) => {
        const a = Math.PI / 2 - Math.PI * round * (i / 14);
        return [side(Math.max(-2, pitch - Math.cos(a) * fat)), Math.min(cy + pitch, Math.max(cy - pitch, cy + Math.sin(a) * fat))];
      });
      if (squared < 1) out.push([[side(pitch + 1), cy], ...fan, ...(round < 1 ? [] : [[side(pitch + 1), cy - pitch] as const])]);
      else whole = ys[k - 1] - half;
    }
    const end = k ? pitch + on - bend : on;
    if (!k || on > bend) out.push(row(k && squared < 1 ? pitch - 1 : -2, Math.min(end, k === ys.length - 1 ? w + 2 : w - pitch + 1), k ? undefined : h + 2));
  }
  // Rows that are finished are one block, with no seams in it.
  if (whole < h) out.push([[-2, whole], [w + 2, whole], [w + 2, h + 2], [-2, h + 2]]);
  return out.map(wound);
}

export const window: Cut = {
  top: 'next',
  at: [0.5, 0.95],
  words: { out: [0, 0.16], in: [0.85, 0.97] },
  look: (p, { from, to, view, small }) => {
    const { w } = view;
    const rows = rowsOf(to, view, small);
    const { pitch } = rows;
    /** How much of it is still road, behind the bus. */
    const tail = w * 0.9 + pitch * 2;
    const all = roadLong(rows, w) + tail;
    const head = lerp(pitch * 0.5, all, span(p, 0.015, 0.985));
    const dashes = from.lines?.[2]?.[0]?.[1];
    return {
      clip: p > 0.985 ? 'all' : polys(laid(rows, view, head - pitch)),
      over: (x, c) => {
        const back = Math.max(0, head - tail);
        const n = Math.ceil((head - back) / (pitch / 5));
        const spine = Array.from({ length: n + 1 }, (_, i) => roadAt(rows, w, lerp(back, head, i / n)));
        // As wide as the row at the bus, and gone at the other end, where it turns into the poster.
        const edge = (way: 1 | -1): Pt[] =>
          spine.map(({ x: X, y: Y, a }, i) => {
            const half = way * (pitch / 2 + 1) * Math.min(1, (back > 0 ? i / n : 1) * 1.5);
            return [X - Math.sin(a) * half, Y + Math.cos(a) * half];
          });
        x.fillStyle = c.from.ink;
        x.beginPath();
        for (const [X, Y] of edge(1)) x.lineTo(X, Y);
        for (const [X, Y] of edge(-1).reverse()) x.lineTo(X, Y);
        x.fill();
        // The line down the middle starts as the one in the street.
        const settle = 1 - span(p, 0.015, 0.09);
        x.strokeStyle = c.from.cream;
        x.globalAlpha = 0.6;
        x.lineWidth = lerp(4, 2.5, settle);
        x.setLineDash([22, 24]);
        const cut = back > 0 ? Math.ceil(n * 0.25) : 0;
        x.lineDashOffset = lerp(back, head, cut / n);
        x.beginPath();
        for (const { x: X, y: Y } of spine.slice(cut)) x.lineTo(X, dashes !== undefined && Math.abs(Y - rows.ys[0]) < 0.5 ? lerp(Y, dashes, settle) : Y);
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
