/**
 * A number made out of that many marks. The digits are drawn here as centre
 * lines with a thickness, not taken from a typeface, so a point can be asked
 * whether it is inside one without a browser or a loaded font.
 */
import type { Again, Ctx, Moment, Painting, Size } from './clock';
import { flown, holeOf, opened, SLANT, slatsFor, type Slat, type Slats } from './cuts/slashes';
import type { Box } from './cuts/cut';
import { bump, clamp, easeOut, full, lerp, noise, tally } from './maths';

export const MARK_CAP = 900;
/** When the words of this poster have gone, as a part of the cut out of it (./cuts/calls). */
export const WORDS_GO = 0.16;
/** Below this many marks a digit, they are strung along its centre line, or nobody could read it. */
const SPARSE = 28;
/** Half the thickness of a digit one unit high. */
const FAT = 0.118;

type Pt = readonly [number, number];
type Line = readonly Pt[];
interface Glyph {
  wide: number;
  lines: Line[];
}
const arc = (cx: number, cy: number, rx: number, ry: number, from: number, to: number): Pt[] =>
  Array.from({ length: 49 }, (_, i) => {
    const a = (lerp(from, to, i / 48) * Math.PI) / 180;
    return [cx + Math.cos(a) * rx, cy + Math.sin(a) * ry] as const;
  });
const SIX: Line[] = [arc(0.42, 0.64, 0.31, 0.25, 0, 360), arc(0.55, 0.62, 0.44, 0.51, 180, 296)];
const GLYPHS: Record<string, Glyph> = {
  0: { wide: 0.84, lines: [arc(0.42, 0.5, 0.31, 0.39, 0, 360)] },
  1: { wide: 0.6, lines: [[[0.17, 0.28], [0.4, 0.11], [0.4, 0.89]]] },
  2: { wide: 0.84, lines: [[...arc(0.42, 0.37, 0.29, 0.26, 192, 396), [0.13, 0.89], [0.74, 0.89]]] },
  3: { wide: 0.84, lines: [arc(0.41, 0.3, 0.27, 0.19, 202, 450), arc(0.41, 0.69, 0.31, 0.2, 270, 518)] },
  4: { wide: 0.9, lines: [[[0.59, 0.89], [0.59, 0.11], [0.1, 0.69], [0.8, 0.69]]] },
  5: { wide: 0.84, lines: [[[0.68, 0.11], [0.2, 0.11], [0.15, 0.48], ...arc(0.41, 0.63, 0.31, 0.26, 215, 510)]] },
  6: { wide: 0.84, lines: SIX },
  7: { wide: 0.8, lines: [[[0.1, 0.11], [0.7, 0.11], [0.3, 0.89]]] },
  8: { wide: 0.84, lines: [arc(0.42, 0.295, 0.26, 0.185, 0, 360), arc(0.42, 0.69, 0.31, 0.2, 0, 360)] },
  9: { wide: 0.84, lines: SIX.map((l) => l.map(([x, y]) => [0.84 - x, 1 - y] as const)) },
  ',': { wide: 0.3, lines: [[[0.17, 0.89], [0.1, 1.06]]] },
  '.': { wide: 0.28, lines: [[[0.14, 0.89], [0.141, 0.89]]] },
  m: { wide: 1.2, lines: [[[0.12, 0.89], [0.12, 0.42]], [...arc(0.33, 0.58, 0.21, 0.17, 180, 360), [0.54, 0.89]], [...arc(0.75, 0.58, 0.21, 0.17, 180, 360), [0.96, 0.89]]] },
};
const BETWEEN = 0.07;

export interface Mark {
  x: number;
  y: number;
  /** The way it lies at rest. */
  turn: number;
  long: number;
  fat: number;
}
export interface MarksLay {
  marks: Mark[];
  /** The digits' centre lines, in place, and their thickness: drawn faintly behind when there are too few marks to carry them. */
  lines: Pt[][];
  thick: number;
  sparse: boolean;
  /** When a cut last had the marks in hand, if one ever did: they were put in their places by it, and need not arrive again. */
  came?: number;
  /** Which slat each mark slides to, worked out once for a window. */
  sent?: { slats: Slats; to: (Slat | undefined)[] };
}

/** A glyph's lines cut into pieces, with the box each piece is in. */
interface Piece {
  ax: number;
  ay: number;
  dx: number;
  dy: number;
  long: number;
  box: [number, number, number, number];
}
const PIECES = new Map<Glyph, Piece[]>();
const piecesOf = (g: Glyph): Piece[] => {
  let out = PIECES.get(g);
  if (!out) {
    out = g.lines.flatMap((l) =>
      l.slice(1).map(([bx, by], i): Piece => {
        const [ax, ay] = l[i];
        return { ax, ay, dx: bx - ax, dy: by - ay, long: Math.max(1e-9, (bx - ax) ** 2 + (by - ay) ** 2), box: [Math.min(ax, bx) - FAT, Math.min(ay, by) - FAT, Math.max(ax, bx) + FAT, Math.max(ay, by) + FAT] };
      }),
    );
    PIECES.set(g, out);
  }
  return out;
};
/** How far a point is from the middle of the digit's line. Infinity if it is outside: asked tens of thousands of times for one number, and most of them are. */
const near = (g: Glyph, x: number, y: number): number => {
  let best = Infinity;
  for (const p of piecesOf(g)) {
    if (x < p.box[0] || x > p.box[2] || y < p.box[1] || y > p.box[3]) continue;
    const t = clamp(((x - p.ax) * p.dx + (y - p.ay) * p.dy) / p.long);
    const [ex, ey] = [x - p.ax - p.dx * t, y - p.ay - p.dy * t];
    best = Math.min(best, ex * ex + ey * ey);
  }
  return Math.sqrt(best);
};

export function layMarks({ w, h }: Size, n: number): MarksLay {
  const text = [...full(n)];
  const glyphs = text.map((ch) => GLYPHS[ch] ?? GLYPHS[0]);
  const wide = glyphs.reduce((s, g) => s + g.wide, 0) + BETWEEN * (glyphs.length - 1);
  const tall = text.includes(',') ? 1.14 : 1;
  const scale = Math.max(1, Math.min((w * 0.985) / wide, (h * 0.985) / tall));
  const left = (w - wide * scale) / 2;
  const top = (h - tall * scale) / 2;
  const boxes: { x: number; g: Glyph }[] = [];
  let at = 0;
  for (const g of glyphs) {
    boxes.push({ x: at, g });
    at += g.wide + BETWEEN;
  }
  const place = (b: number, x: number, y: number): Pt => [left + (boxes[b].x + x) * scale, top + y * scale];
  const lines = boxes.flatMap(({ g }, b) => g.lines.map((l) => l.map(([x, y]) => place(b, x, y))));
  const { marks: want } = tally(n, MARK_CAP);
  const digits = Math.max(1, text.filter((c) => /[\dm]/.test(c)).length);
  const sparse = want / digits < SPARSE;
  const marks = !want ? [] : sparse ? strung(lines, want, scale) : filled(boxes, want, place, scale);
  return { marks, lines, thick: FAT * 2 * scale, sparse };
}

/** Marks laid end to end along the centre lines. */
function strung(lines: Pt[][], want: number, scale: number): Mark[] {
  const parts = lines.flatMap((l) => l.slice(1).map((b, i) => ({ a: l[i], b, long: Math.hypot(b[0] - l[i][0], b[1] - l[i][1]) })));
  const length = parts.reduce((s, p) => s + p.long, 0);
  const step = length / want;
  let k = 0;
  let before = 0;
  return Array.from({ length: want }, (_, i) => {
    const s = (i + 0.5) * step;
    while (k < parts.length - 1 && before + parts[k].long < s) before += parts[k++].long;
    const p = parts[k];
    const t = clamp((s - before) / Math.max(1e-6, p.long));
    return { x: lerp(p.a[0], p.b[0], t), y: lerp(p.a[1], p.b[1], t), turn: Math.atan2(p.b[1] - p.a[1], p.b[0] - p.a[0]), long: Math.min(step * 0.8, scale * 0.3), fat: scale * 0.13 };
  });
}

/** Exactly `want` marks on a slanting grid inside the digits: find the grid that just holds enough, then lose the ones nearest an edge. */
function filled(boxes: { x: number; g: Glyph }[], want: number, place: (b: number, x: number, y: number) => Pt, scale: number): Mark[] {
  // `most`: it is only being counted, and that many will do.
  const grid = (s: number, most = Infinity) => {
    const out: { b: number; x: number; y: number; d: number }[] = [];
    for (const [b, { x: bx, g }] of boxes.entries()) {
      for (let row = 0, y = 0.02 + s * 0.35; y < 1.12 && row < 400; row++, y += s * 0.9) {
        // One grid for the whole number, so the rows run on from digit to digit.
        const shift = (row % 2) * 0.5 * s;
        for (let k = Math.ceil((bx - shift) / s); k * s + shift < bx + g.wide; k++) {
          const x = k * s + shift - bx;
          const d = near(g, x, y);
          if (d < FAT - s * 0.1 && out.push({ b, x, y, d }) >= most) return out;
        }
      }
    }
    return out;
  };
  let lo = 0.008;
  let hi = 0.3;
  for (let i = 0; i < 18; i++) {
    const mid = (lo + hi) / 2;
    if (grid(mid, want).length >= want) lo = mid;
    else hi = mid;
  }
  const all = grid(lo);
  const spare = new Set([...all].sort((a, b) => b.d - a.d).slice(0, Math.max(0, all.length - want)));
  return all
    .filter((p) => !spare.has(p))
    .sort((a, b) => a.b - b.b || a.y - b.y || a.x - b.x)
    .map((p) => {
      const [x, y] = place(p.b, p.x, p.y);
      return { x, y, turn: -Math.PI / 4, long: lo * scale * 0.94, fat: lo * scale * 0.42 };
    });
}

/** Lit in turn, ten a second, with a pause before it goes round again. */
export const LIT_A_SECOND = 10;

/** How lit mark `i` is when the light has got to `head`. */
const litAt = (i: number, head: number): number => (head >= i ? clamp(1 - (head - i) / 20) : 0);
const headAt = (l: MarksLay, m: Moment): number => {
  const s = l.came === undefined ? m.age - 2.2 : m.t - l.came - 0.6;
  return m.still || s < 0 ? -99 : (s * LIT_A_SECOND) % (l.marks.length + 24);
};
const turnOf = (lit: number): number => ((1 - (1 - lit) ** 3) * Math.PI) / 2;

/** The marks of a row are beads on a wire: they keep their order as they are shared out along it, so none has to pass another. */
function sendTo(l: MarksLay, slats: Slats, to: Box): (Slat | undefined)[] {
  const rows = new Map<number, { slats: Slat[]; marks: number[] }>();
  for (const s of slats.all) {
    if (!rows.has(s.row)) rows.set(s.row, { slats: [], marks: [] });
    rows.get(s.row)!.slats.push(s);
  }
  const last = Math.max(...rows.keys());
  l.marks.forEach((p, i) => rows.get(clamp(Math.floor(((p.x - to.x + p.y - to.y) * Math.SQRT1_2) / slats.fat), 0, last))?.marks.push(i));
  const out: (Slat | undefined)[] = [];
  for (const r of rows.values()) {
    r.marks.sort((a, b) => l.marks[a].x - l.marks[a].y - l.marks[b].x + l.marks[b].y);
    r.slats.sort((a, b) => a.x - a.y - b.x + b.y);
    r.marks.forEach((i, k) => (out[i] = r.slats[Math.floor(((k + 0.5) / r.marks.length) * r.slats.length)]));
  }
  return out;
}

/** A slanting mark: its middle, half its length and half its thickness. */
export type Bar = [x: number, y: number, ux: number, uy: number, vx: number, vy: number];
/** Hundreds of them in one go, which is a good deal quicker than turning the page for each. */
export function bars(x: Ctx, list: readonly Bar[]): void {
  x.beginPath();
  for (const [X, Y, ux, uy, vx, vy] of list) {
    x.moveTo(X - ux - vx, Y - uy - vy);
    x.lineTo(X + ux - vx, Y + uy - vy);
    x.lineTo(X + ux + vx, Y + uy + vy);
    x.lineTo(X - ux + vx, Y - uy + vy);
    x.closePath();
  }
  x.fill();
}

/**
 * The number coming apart (see ./cuts/calls): each mark slides along its own
 * slant to a slat of the view, then the slat opens and the marks are its two
 * lips until it meets its neighbours.
 */
function apart(x: Ctx, l: MarksLay, m: Moment, to: Box): void {
  const s = slatsFor(to);
  if (l.sent?.slats !== s) l.sent = { slats: s, to: sendTo(l, s, to) };
  const line = clamp(l.marks[0]?.fat ?? 6, 4, 9);
  const each = Math.max(2, Math.ceil(l.marks.length / Math.max(1, s.all.length)));
  // Whatever was lit goes out as they set off.
  const head = headAt(l, m);
  const dim = clamp(1 - m.out / 0.08);
  const [plain, bright]: Bar[][] = [[], []];
  l.marks.forEach((p, i) => {
    const slat = l.sent!.to[i];
    if (!slat) return;
    const q = flown(m.out, slat.late);
    if (q >= 1) return;
    const lit = litAt(i, head) * dim;
    const u = (((i * 0.618) % 1) - 0.5) * s.long * 0.7;
    const X = lerp(p.x, slat.x + to.x + u * Math.cos(SLANT), q);
    const Y = lerp(p.y, slat.y + to.y + u * Math.sin(SLANT), q);
    const turn = lerp(p.turn, SLANT, q) + turnOf(lit);
    const long = (lerp(p.long, s.long / each, q) * (1 + lit * 0.18)) / 2;
    const fat = (lerp(p.fat, line, q) * (1 + lit * 0.18)) / 2;
    const [ux, uy, vx, vy] = [Math.cos(turn) * long, Math.sin(turn) * long, -Math.sin(turn) * fat, Math.cos(turn) * fat];
    (lit > 0.03 ? bright : plain).push([X, Y, ux, uy, vx, vy]);
  });
  x.fillStyle = m.colours.mark;
  bars(x, bright);
  x.fillStyle = m.colours.text;
  bars(x, plain);
  for (const slat of s.all) {
    const landed = clamp((flown(m.out, slat.late) - 0.75) * 4);
    const q = opened(m.out, slat.late);
    if (landed <= 0) continue;
    const hole = holeOf(q, s);
    // Gone before it meets the next one: two lips pressed together are only a scratch.
    const lip = line * (1 - q * 0.4) * clamp((0.86 - hole.fat / s.fat) * 7);
    if (lip < 1.2) continue;
    const long = Math.max(s.long * landed * 0.55, q > 0 ? hole.long : 0) + lip * (q > 0 ? 1 : 0);
    const fat = (q > 0 ? hole.fat : 0) + lip;
    x.save();
    x.translate(slat.x + to.x, slat.y + to.y);
    x.rotate(SLANT);
    x.fillRect(-long / 2, -fat / 2, long, fat);
    if (q > 0) x.clearRect(-hole.long / 2, -hole.fat / 2, hole.long, hole.fat);
    x.restore();
  }
}

/** The digits themselves, faintly; and if there is not one mark to put on them, a dashed line down their middle. */
function behind(x: Ctx, l: MarksLay, m: Moment): void {
  x.strokeStyle = m.colours.line;
  x.lineWidth = l.thick;
  x.lineCap = x.lineJoin = 'round';
  x.beginPath();
  for (const line of l.lines) line.forEach(([X, Y], i) => (i ? x.lineTo(X, Y) : x.moveTo(X, Y)));
  x.stroke();
  if (l.marks.length) return;
  x.strokeStyle = m.colours.soft;
  x.lineWidth = Math.max(2, l.thick * 0.07);
  x.setLineDash([l.thick * 0.3, l.thick * 0.3]);
  x.lineDashOffset = m.still ? 0 : -m.t * 16;
  x.stroke();
  x.setLineDash([]);
}

export const marks: Painting<number, MarksLay> = {
  cuts: true,
  lay: (size, n, was) => ({ ...layMarks(size, n), came: was?.came }),
  // The middle line of every mark, and how fat they are.
  mark: ({ w, h }, l) => ({
    x: 0, y: 0, w, h,
    lines: l.marks.map((p) => {
      const [u, v] = [(Math.cos(p.turn) * p.long) / 2, (Math.sin(p.turn) * p.long) / 2];
      return [[p.x - u, p.y - v], [p.x + u, p.y + v]] as const;
    }),
    spots: l.marks.slice(0, 1).map((p) => ({ x: p.x - p.long / 2, y: p.y - p.fat / 2, w: p.long, h: p.fat })),
  }),
  paint(x: Ctx, { w, h }: Size, l: MarksLay, m: Moment): Again {
    const c = m.colours;
    // Too few marks to be read without the digits behind them: those go as the words round them do, and come back the same way.
    if (l.sparse && m.sheet) x.globalAlpha = m.out > 0 ? 1 - clamp(m.out / WORDS_GO) : clamp((m.into - 0.8) / 0.16);
    if (l.sparse && x.globalAlpha) behind(x, l, m);
    x.globalAlpha = 1;
    if (m.sheet && m.out > 0) {
      apart(x, l, m, m.sheet);
      return true;
    }
    if (m.sheet) {
      // On its way in: the cut before is putting them in their places (./cuts/talk).
      l.came = m.t;
      return false;
    }
    if (l.sparse && !l.marks.length) return m.still ? false : 'calm';
    const n = l.marks.length;
    const head = headAt(l, m);
    for (let i = 0; i < n; i++) {
      const p = l.marks[i];
      const late = noise(i, 5);
      const q = m.still || l.came !== undefined ? 1 : easeOut((m.age - late * 0.7) / 1.3);
      const X = lerp(noise(i, 6) * w, p.x, q);
      const Y = lerp(noise(i, 7) * h, p.y, q);
      const lit = litAt(i, head);
      const push = m.at && !m.still ? bump(Math.hypot(m.at.x - X, m.at.y - Y), 70) : 0;
      const grow = 1 + lit * 0.18 + push * 0.25;
      x.save();
      x.translate(X, Y);
      x.rotate(p.turn + (1 - q) * (late * 8 - 4) + turnOf(lit) + push * 1.6);
      x.fillStyle = lit > 0.03 || push > 0.25 ? c.mark : c.text;
      x.fillRect((-p.long / 2) * grow, (-p.fat / 2) * grow, p.long * grow, p.fat * grow);
      x.restore();
    }
    return true;
  },
};
