/**
 * A number made out of that many marks. The digits are drawn here as centre
 * lines with a thickness, not taken from a typeface, so a point can be asked
 * whether it is inside one without a browser or a loaded font.
 */
import type { Again, Ctx, Moment, Painting, Size } from './clock';
import { bump, clamp, easeOut, full, lerp, noise, tally } from './maths';

export const MARK_CAP = 900;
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
}

const near = (lines: readonly Line[], x: number, y: number): number => {
  let best = Infinity;
  for (const l of lines)
    for (let i = 1; i < l.length; i++) {
      const [ax, ay] = l[i - 1];
      const dx = l[i][0] - ax;
      const dy = l[i][1] - ay;
      const t = clamp(((x - ax) * dx + (y - ay) * dy) / Math.max(1e-9, dx * dx + dy * dy));
      best = Math.min(best, Math.hypot(x - ax - dx * t, y - ay - dy * t));
    }
  return best;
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
  const grid = (s: number) => {
    const out: { b: number; x: number; y: number; d: number }[] = [];
    boxes.forEach(({ x: bx, g }, b) => {
      for (let row = 0, y = 0.02 + s * 0.35; y < 1.12 && row < 400; row++, y += s * 0.9) {
        // One grid for the whole number, so the rows run on from digit to digit.
        const shift = (row % 2) * 0.5 * s;
        for (let k = Math.ceil((bx - shift) / s); k * s + shift < bx + g.wide; k++) {
          const x = k * s + shift - bx;
          const d = near(g.lines, x, y);
          if (d < FAT - s * 0.1) out.push({ b, x, y, d });
        }
      }
    });
    return out;
  };
  let lo = 0.008;
  let hi = 0.3;
  for (let i = 0; i < 18; i++) {
    const mid = (lo + hi) / 2;
    if (grid(mid).length >= want) lo = mid;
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

export const marks: Painting<number, MarksLay> = {
  lay: (size, n) => layMarks(size, n),
  paint(x: Ctx, { w, h }: Size, l: MarksLay, m: Moment): Again {
    const c = m.colours;
    if (l.sparse) {
      x.strokeStyle = c.line;
      x.lineWidth = l.thick;
      x.lineCap = x.lineJoin = 'round';
      x.beginPath();
      for (const line of l.lines) line.forEach(([X, Y], i) => (i ? x.lineTo(X, Y) : x.moveTo(X, Y)));
      x.stroke();
      if (!l.marks.length) {
        x.strokeStyle = c.soft;
        x.lineWidth = Math.max(2, l.thick * 0.07);
        x.setLineDash([l.thick * 0.3, l.thick * 0.3]);
        x.lineDashOffset = m.still ? 0 : -m.t * 16;
        x.stroke();
        x.setLineDash([]);
        return m.still ? false : 'calm';
      }
    }
    const n = l.marks.length;
    const head = m.still || m.age < 2.2 ? -99 : ((m.age - 2.2) * LIT_A_SECOND) % (n + 24);
    for (let i = 0; i < n; i++) {
      const p = l.marks[i];
      const late = noise(i, 5);
      const q = m.still ? 1 : easeOut((m.age - late * 0.7) / 1.3);
      const X = lerp(noise(i, 6) * w, p.x, q);
      const Y = lerp(noise(i, 7) * h, p.y, q);
      const lit = head >= i ? clamp(1 - (head - i) / 20) : 0;
      const spin = 1 - (1 - lit) ** 3;
      const push = m.at && !m.still ? bump(Math.hypot(m.at.x - X, m.at.y - Y), 70) : 0;
      const grow = 1 + lit * 0.18 + push * 0.25;
      x.save();
      x.translate(X, Y);
      x.rotate(p.turn + (1 - q) * (late * 8 - 4) + (spin * Math.PI) / 2 + push * 1.6);
      x.fillStyle = lit > 0.03 || push > 0.25 ? c.mark : c.text;
      x.fillRect((-p.long / 2) * grow, (-p.fat / 2) * grow, p.long * grow, p.fat * grow);
      x.restore();
    }
    return true;
  },
};
