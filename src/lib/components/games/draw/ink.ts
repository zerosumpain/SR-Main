// The drawing in a browser, for the TV and the drawer's phone: folding the
// changes the wire sends (`toWire` / `toScreen` in $lib/games/draw-guess) into
// one held drawing, and painting it on a canvas. Types only from the rules, so
// the word list stays out of the browser's bundle.
//
// Nothing here is reactive (svelte5-pitfalls §1). The painter draws only what
// was added since it last painted, so a TV's slow web view never redraws a
// whole picture to show one more centimetre of line.

import type { Color, DrawOp, Stroke, Width } from '$lib/games/draw-guess';

/** The canvas is a square 0…CANVAS on both axes (the rules' `CANVAS`). */
export const CANVAS = 1000;
/** The sketchbook page: the same in every light, and what the eraser paints. */
export const PAPER = '#fbf7ef';
/** The app's inks (SR-AppleApp DrawGuessInk), so a drawing looks the same on both. */
export const INK: Record<Color, string> = {
  black: '#1f1b16',
  red: '#c8372d',
  orange: '#e07a1f',
  yellow: '#e3b22b',
  green: '#2e8540',
  blue: '#2f5fa8',
  purple: '#6b4a9b',
  brown: '#7a4a22',
  white: PAPER,
};
export const inkName = (c: Color) => (c === 'white' ? 'Eraser' : c[0].toUpperCase() + c.slice(1));

export interface DrawingWire {
  revision: number;
  since: number | null;
  strokes: Stroke[] | null;
  ops: DrawOp[] | null;
}

export interface Held {
  revision: number;
  strokes: Stroke[];
}

const copy = (s: Stroke): Stroke => ({ id: s.id, color: s.color, width: s.width, points: s.points.slice() });
export const copyStrokes = (list: readonly Stroke[]): Stroke[] => list.map(copy);

/** Add points to stroke `id`, or start it on top: what the server does with a `stroke`. */
export function addPoints(strokes: Stroke[], id: number, color: Color, width: Width, points: [number, number][]): void {
  const s = strokes.find((x) => x.id === id);
  if (s) s.points.push(...points);
  else strokes.push({ id, color, width, points: points.slice() });
}

/**
 * What a screen holds after `wire`: the whole drawing when it sends one, else
 * `held` (changed in place) with the changes it does not have yet. The same
 * frame twice changes nothing.
 */
export function fold(held: Held | null, wire: DrawingWire): Held {
  if (wire.strokes) return { revision: wire.revision, strokes: copyStrokes(wire.strokes) };
  const h = held ?? { revision: wire.since ?? 0, strokes: [] };
  for (const op of wire.ops ?? []) {
    if (op.seq <= h.revision) continue;
    if (op.op === 'undo') h.strokes.pop();
    else if (op.op === 'clear') h.strokes = [];
    else addPoints(h.strokes, op.id, op.color, op.width, op.points);
    h.revision = op.seq;
  }
  h.revision = Math.max(h.revision, wire.revision);
  return h;
}

/** The hint ("___ c____") as words of cells: a letter, or null for a blank. */
export function hintWords(hint: string): (string | null)[][] {
  return hint.split(' ').map((w) => [...w].map((c) => (c === '_' ? null : c)));
}

/** Whether a line turns more than about 55° at `b`. */
export function sharp(a: [number, number] | undefined, b: [number, number], c: [number, number]): boolean {
  if (!a) return false;
  const [ux, uy, vx, vy] = [b[0] - a[0], b[1] - a[1], c[0] - b[0], c[1] - b[1]];
  return ux * vx + uy * vy < 0.57 * Math.hypot(ux, uy) * Math.hypot(vx, vy);
}

/** Paints strokes on a square canvas, adding only what is new when the drawing just grew. */
export class InkPainter {
  private done: { id: number; n: number }[] = [];
  private readonly ctx: CanvasRenderingContext2D | null;

  constructor(private readonly canvas: HTMLCanvasElement) {
    this.ctx = canvas.getContext('2d', { alpha: false });
    this.fit();
  }

  /** Match the canvas's pixels to its size on screen; true when that wiped it. */
  fit(): boolean {
    const side = Math.max(1, Math.min(1200, Math.round(this.canvas.clientWidth * Math.min(2, window.devicePixelRatio || 1))));
    if (this.canvas.width === side && this.done.length) return false;
    this.canvas.width = side;
    this.canvas.height = side;
    this.wipe();
    return true;
  }

  private wipe(): void {
    this.done = [];
    const c = this.ctx;
    if (!c) return;
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.fillStyle = PAPER;
    c.fillRect(0, 0, this.canvas.width, this.canvas.height);
    const k = this.canvas.width / CANVAS;
    c.setTransform(k, 0, 0, k, 0, 0);
    c.lineCap = 'round';
    c.lineJoin = 'round';
  }

  paint(strokes: readonly Stroke[]): void {
    const last = this.done.length - 1;
    const grew =
      last < strokes.length &&
      this.done.every((d, i) => {
        const s = strokes[i];
        // Only the top stroke may have grown: ink added under another would show over it.
        return !!s && s.id === d.id && (s.points.length === d.n || (i === strokes.length - 1 && s.points.length > d.n));
      });
    if (!grew) this.wipe();
    for (let i = Math.max(0, this.done.length - 1); i < strokes.length; i++) {
      const s = strokes[i];
      const from = this.done[i]?.n ?? 0;
      if (from < s.points.length) this.line(s, from);
      this.done[i] = { id: s.id, n: s.points.length };
    }
  }

  /**
   * Ink from point `from` on, curved through the midpoints so quick lines are
   * not all angles; a sharp turn (a roof, a star) keeps its point.
   */
  private line(s: Stroke, from: number): void {
    const c = this.ctx;
    if (!c) return;
    const p = s.points;
    const ink = INK[s.color] ?? INK.black;
    c.beginPath();
    if (p.length === 1) {
      // A tap: a dot.
      c.fillStyle = ink;
      c.arc(p[0][0], p[0][1], s.width / 2, 0, Math.PI * 2);
      c.fill();
      return;
    }
    c.strokeStyle = ink;
    c.lineWidth = s.width;
    const mid = (i: number): [number, number] => (i <= 0 ? p[0] : [(p[i - 1][0] + p[i][0]) / 2, (p[i - 1][1] + p[i][1]) / 2]);
    const start = Math.max(0, from - 1);
    c.moveTo(...mid(start));
    for (let i = start; i < p.length - 1; i++) {
      if (sharp(p[i - 1], p[i], p[i + 1])) {
        c.lineTo(...p[i]);
        c.lineTo(...mid(i + 1));
      } else c.quadraticCurveTo(p[i][0], p[i][1], ...mid(i + 1));
    }
    // To the pen itself.
    c.lineTo(...p[p.length - 1]);
    c.stroke();
  }
}
