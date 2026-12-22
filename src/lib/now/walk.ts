/**
 * The year's walking as one line, folded to fit. The whole track is a fixed
 * distance, so 46 km in January looks like 46 km; it only steps up when I
 * have walked further than it.
 */
import { disc, mix, tag } from './brush';
import type { Again, Ctx, Moment, Painting, Size } from './clock';
import { clamp, easeOut, lerp, whole } from './maths';

/** Land's End to John o'Groats by road, the way it is usually measured. */
export const END_TO_END = 1407;
const MARATHON = 42.195;

/** How long the whole track is: 2,500 km, then the next round length that holds the walk. */
export function trackFor(km: number): number {
  const need = Math.max(0, Number.isFinite(km) ? km : 0);
  if (need <= 2500) return 2500;
  const ten = 10 ** Math.floor(Math.log10(need));
  return [1, 2.5, 5, 10].map((k) => k * ten).find((k) => k >= need) ?? ten * 10;
}
/** Something to hold the distance up against, true at every size; null when there is nothing to say yet. */
export function walkWords(km: number): string | null {
  const n = whole(km);
  const say = (v: number) => v.toLocaleString('en-GB');
  if (n >= END_TO_END * 2) return `That's Land's End to John o'Groats by road (${say(END_TO_END)} km), ${say(Math.floor(n / END_TO_END))} times over.`;
  if (n > END_TO_END) return `That's Land's End to John o'Groats by road (${say(END_TO_END)} km), and ${say(n - END_TO_END)} km of the way home again.`;
  const runs = Math.floor(n / MARATHON);
  return runs >= 1 ? `That's ${runs === 1 ? 'a marathon' : `${say(runs)} marathons`}, taken at a stroll.` : null;
}

interface Piece {
  long: number;
  /** Where it starts, along the track. */
  from: number;
  y: number;
  x0: number;
  x1: number;
  /** A bend: its middle, and the way it turns. */
  bend: { cx: number; cy: number; right: boolean } | null;
}
export interface Track {
  pieces: Piece[];
  long: number;
  pitch: number;
  /** How wide the line is. */
  wide: number;
}
/** The rows that stop short, to leave room for the figure. Shared with the page, which puts the words there. */
export const FOLD = { wide: { rows: 12, short: [3, 8], from: 0.6 }, small: { rows: 14, short: [99, 99], from: 0 } } as const;

export function layTrack(size: Size, small: boolean): Track {
  const { w, h } = size;
  const fold = FOLD[small ? 'small' : 'wide'];
  const pitch = h / fold.rows;
  const r = pitch / 2;
  const wide = pitch * 0.56;
  const [left, right] = [r + (small ? 12 : 26), w - r - (small ? 12 : 26)];
  const pieces: Piece[] = [];
  let from = 0;
  const add = (p: Omit<Piece, 'from'>) => {
    pieces.push({ ...p, from });
    from += p.long;
  };
  for (let i = 0; i < fold.rows; i++) {
    const y = (i + 0.5) * pitch;
    const going = i % 2 === 0;
    const start = (row: number) => (row >= fold.short[0] && row <= fold.short[1] ? w * fold.from + r : left);
    // The left end of a row is shared with the row it bends round to.
    const near = start(i);
    const last = i === fold.rows - 1;
    const x0 = i === 0 ? 0 : going ? near : right;
    const x1 = going ? right : last ? left : near;
    add({ long: Math.abs(x1 - x0), y, x0, x1, bend: null });
    if (!last) add({ long: Math.PI * r, y, x0: x1, x1, bend: { cx: x1, cy: y + r, right: going } });
  }
  return { pieces, long: from, pitch, wide };
}

/** Where a distance along the track is, and which way it is heading. */
export function along(track: Track, s: number): { x: number; y: number; a: number } {
  const at = clamp(s, 0, track.long);
  const p = track.pieces.find((q) => at <= q.from + q.long) ?? track.pieces[track.pieces.length - 1];
  const q = p.long ? (at - p.from) / p.long : 0;
  if (!p.bend) return { x: lerp(p.x0, p.x1, q), y: p.y, a: p.x1 >= p.x0 ? 0 : Math.PI };
  const r = track.pitch / 2;
  const turn = -Math.PI / 2 + (p.bend.right ? 1 : -1) * Math.PI * q;
  return { x: p.bend.cx + Math.cos(turn) * r, y: p.bend.cy + Math.sin(turn) * r, a: turn + (p.bend.right ? Math.PI / 2 : -Math.PI / 2) };
}

function line(x: Ctx, track: Track, from: number, to: number): void {
  const r = track.pitch / 2;
  x.beginPath();
  for (const p of track.pieces) {
    const a = clamp((from - p.from) / (p.long || 1));
    const b = clamp((to - p.from) / (p.long || 1));
    if (b <= a) continue;
    if (!p.bend) {
      x.lineTo(lerp(p.x0, p.x1, a), p.y);
      x.lineTo(lerp(p.x0, p.x1, b), p.y);
    } else {
      const way = p.bend.right ? 1 : -1;
      x.arc(p.bend.cx, p.bend.cy, r, -Math.PI / 2 + way * Math.PI * a, -Math.PI / 2 + way * Math.PI * b, !p.bend.right);
    }
  }
  x.stroke();
}

/** The dot at the end, as a part of the line's width, and its middle as a part of the dot. */
const DOT = 0.86;
export const PIP = 0.35;
/** How much of the cut out of here goes by before the dot opens. Its middle turns orange in that time. */
export const TURNED = 0.03;
const dotAt = (lay: WalkLay, done: number) => ({ x: Math.max(along(lay, done).x, lay.wide + 4), y: along(lay, done).y });

/** The marker's lap, then a rest where the walking has got to. */
const LAP = 26;
const REST = 4;
const GROW = 2.6;

interface WalkLay extends Track {
  km: number;
  all: number;
}
export const walk: Painting<number, WalkLay> = {
  lay: (size, km, _was, m) => ({ ...layTrack(size, m.small), km: Math.max(0, km), all: trackFor(km) }),
  cuts: true,
  mark: (_size, lay) => {
    const { x, y } = dotAt(lay, (lay.km * lay.long) / lay.all);
    const r = lay.wide * DOT;
    // The dot at the end, for the cut out of here, and the rows of the track for the one in.
    return { x: x - r, y: y - r, w: r * 2, h: r * 2, lines: lay.pieces.filter((p) => !p.bend).map((p) => [[p.x0, p.y], [p.x1, p.y]] as const) };
  },
  paint(x: Ctx, size: Size, lay: WalkLay, m: Moment): Again {
    const c = m.colours;
    const { km, all, long, wide, pitch } = lay;
    const per = long / all;
    // Left before it had finished: it gets there as the cut begins, because the cut grows out of the end of it.
    const leaving = clamp(m.out / TURNED);
    const grown = m.still ? 1 : Math.max(leaving, easeOut(m.age / GROW));
    const done = km * per * grown;
    x.lineCap = 'butt';
    x.lineJoin = 'round';
    // The whole road, as wide as it will be once it is walked: in January that is nearly all there is to see.
    x.strokeStyle = mix(c.ground, c.line, 0.62);
    x.lineWidth = wide;
    line(x, lay, 0, long);
    const step = wide * 0.62;
    x.strokeStyle = c.ground;
    x.lineWidth = Math.max(1.6, wide * 0.07);
    x.setLineDash([step, step * 1.5]);
    line(x, lay, 0, long);
    x.setLineDash([]);
    const turn = Math.min(done, END_TO_END * per);
    x.lineWidth = wide;
    x.strokeStyle = c.mark;
    if (done > 0) line(x, lay, 0, turn);
    x.strokeStyle = c.mark2;
    if (done > turn) line(x, lay, turn, done);
    // Footsteps going by.
    if (done > 0) {
      x.strokeStyle = c.ground;
      x.globalAlpha = 0.42;
      x.lineWidth = Math.max(1.6, wide * 0.07);
      x.setLineDash([step, step * 1.5]);
      x.lineDashOffset = m.still ? 0 : -m.t * 26;
      line(x, lay, 0, done);
      x.setLineDash([]);
      x.globalAlpha = 1;
    }
    notches(x, lay, done, per, m);

    // Where it has got to.
    const head = dotAt(lay, done);
    const beat = m.still ? 0 : Math.sin(m.t * 2.4) * 0.05 * (1 - leaving);
    x.fillStyle = c.text;
    disc(x, head.x, head.y, wide * (DOT + beat));
    x.fillStyle = mix(c.ground, c.orange, leaving);
    disc(x, head.x, head.y, wide * DOT * PIP);

    // A marker goes over it all again, saying how far it is; the pointer moves it by hand.
    const pointed = m.at && nearest(lay, m.at.x, m.at.y);
    const lap = (m.age - GROW - 1.2) % (LAP + REST);
    const s = leaving > 0 ? null : typeof pointed === 'number' ? Math.min(pointed, done) : !m.still && m.age > GROW + 1.2 && lap < LAP && km > 60 ? (lap / LAP) * done : null;
    if (s !== null) {
      const at = along(lay, s);
      x.fillStyle = c.ground;
      disc(x, at.x, at.y, wide * 0.42);
      x.fillStyle = c.text;
      disc(x, at.x, at.y, wide * 0.24);
      const top = at.y - pitch * 0.5 - 30;
      tag(x, `${Math.round(s / per).toLocaleString('en-GB')} km`, at.x, top < 0 ? at.y + pitch * 0.45 : top, size.w, { block: c.text, words: c.ground });
    }
    return m.age < GROW || m.at ? true : 'calm';
  },
};

/** A notch every 25th of the track, a longer one with its distance every fifth. */
function notches(x: Ctx, lay: WalkLay, done: number, per: number, m: Moment): void {
  const c = m.colours;
  const { wide, all } = lay;
  for (let i = 1; i < 25; i++) {
    const s = (i / 25) * all * per;
    const at = along(lay, s);
    const big = i % 5 === 0;
    const walked = s <= done;
    x.save();
    x.translate(at.x, at.y);
    x.rotate(at.a);
    x.fillStyle = walked ? c.ground : c.soft;
    x.fillRect(-1.5, -wide / 2, big ? 4 : 2.5, wide * (big ? 1 : 0.42));
    x.restore();
    const flat = Math.abs(Math.sin(at.a)) < 0.05;
    if (!big || !flat || at.x > (m.small ? 280 : 1e6)) continue;
    // Beside its own notch, on whatever the line is made of there.
    const words = `${Math.round((i / 25) * all).toLocaleString('en-GB')} km`;
    tag(x, words, at.x + 6 + (words.length * 8.4 + 16) / 2, at.y - 14, 1e6, { block: !walked ? c.ground : s > END_TO_END * per ? c.mark2 : c.mark, words: walked ? c.ground : c.soft });
  }
}

/** The distance along the walked part nearest a point, or null when it is nowhere near the line. */
export function nearest(track: Track, px: number, py: number): number | null {
  let [best, at] = [track.pitch * 0.8, null as number | null];
  for (const p of track.pieces) {
    if (p.bend) continue;
    const X = clamp(px, Math.min(p.x0, p.x1), Math.max(p.x0, p.x1));
    const d = Math.hypot(X - px, p.y - py);
    if (d < best) [best, at] = [d, p.from + Math.abs(X - p.x0)];
  }
  return at;
}
