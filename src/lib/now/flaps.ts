/**
 * A split-flap board. A line of text is set out on so many flaps, and the
 * flaps turn over until they get there: once when the board is first seen,
 * again when a comment count really changes, and now and then when the page
 * nudges a line, because no board of this kind can leave itself alone. Under
 * each line, the size of the argument in small lamps.
 */
import { LONG, type Again, type Ctx, type Moment, type Painting, type Size } from './clock';
import { clamp, full, noise, tally, whole } from './maths';
import { fade } from './palette';

export const MAX_ROWS = 3;
/** How many flaps go across for a title, and for the number of comments. */
export const flapsAcross = (width: number): number => (width <= 820 ? 18 : width <= 1120 ? 28 : 42);
export const COUNT_FLAPS = 5;
/** The most lamps in a row. A phone has room for fewer, so each stands for more. */
export const lampCap = (small: boolean): number => (small ? 60 : 110);

/** Capitals and plain marks: what would be printed on the flaps. Pictures are left out. */
export const flapText = (title: string): string =>
  title
    .replace(/[‘’ʼ]/g, "'")
    .replace(/[“”]/g, '"')
    .replace(/[‐-―−]/g, '-')
    .replace(/…/g, '...')
    .replace(/[^\p{L}\p{N}\p{P}\p{Sc}\p{Sm}\s]/gu, '')
    .replace(/\s+/g, ' ')
    .trim()
    .toLocaleUpperCase('en-GB');

/** A title in rows of `cols` flaps, never more than `most`: `cut` says it had to be ended early. */
export function boardRows(title: string, cols: number, most = MAX_ROWS): { rows: string[]; cut: boolean } {
  const wide = Math.max(4, whole(cols));
  const rows: string[] = [];
  let line = '';
  // A word longer than the board is broken up; the titles themselves are short.
  const words = flapText(title).split(' ').flatMap((w) => {
    const letters = [...w];
    return Array.from({ length: Math.ceil(letters.length / wide) }, (_, i) => letters.slice(i * wide, (i + 1) * wide).join(''));
  });
  for (const word of words) {
    const next = line ? `${line} ${word}` : word;
    if ([...next].length <= wide) line = next;
    else {
      rows.push(line);
      line = word;
    }
  }
  if (line) rows.push(line);
  if (rows.length <= most) return { rows, cut: false };
  const kept = rows.slice(0, most);
  const end = [...kept[most - 1]].slice(0, wide - 3).join('').replace(/[\s,;:.-]+$/, '');
  kept[most - 1] = `${end}...`;
  return { rows: kept, cut: true };
}
/** The comment count on its own flaps, lined up on the right. */
export const countFlaps = (comments: number): string => {
  const n = whole(comments);
  const text = n < 10_000 ? n.toLocaleString('en-GB') : n < 100_000 ? String(n) : n < 1_000_000 ? `${Math.floor(n / 1000)}K` : full(n).toUpperCase();
  return (n ? text : '').padStart(COUNT_FLAPS, ' ');
};

export interface FlapData {
  rows: string[];
  cols: number;
  /** Which line of the board, so they do not all turn at once. */
  line: number;
  /** A count is in the second colour, and only its changed flaps turn over. */
  count?: boolean;
  /** Flaps in the second colour on a line that has both, as [first, after the last]. They are figures, so they never fidget. */
  figures?: [number, number][];
  /** Goes up by one when this line is to fidget. */
  nudge?: number;
  /** The label face, read from the page. */
  face: string;
}
interface Cell {
  ch: string;
  was: string;
  x: number;
  y: number;
  i: number;
}
interface FlapLay {
  cells: Cell[];
  nudge: number;
  /** It was laid out again because it was nudged, not because it says something else. */
  fidget: boolean;
  w: number;
  h: number;
}
const GAP = 2;
const WHEEL = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';
const TURN = 0.085;

/** What a flap shows `s` seconds after it set off for `ch`, `turns` flaps away, and how far the current one has fallen. */
export function flapAt(ch: string, was: string, i: number, s: number, turns: number): { now: string; next: string; fall: number } {
  if (s >= turns * TURN) return { now: ch, next: ch, fall: 1 };
  if (s <= 0) return { now: was, next: was, fall: 1 };
  const step = Math.floor(s / TURN);
  const show = (k: number) => {
    if (k <= 0) return was;
    if (k >= turns) return ch;
    const wheel = /\d/.test(ch) ? '0123456789' : WHEEL;
    const end = Math.max(0, wheel.indexOf(ch));
    return wheel[(end - (turns - k) + wheel.length * 4 + (wheel.indexOf(ch) < 0 ? i : 0)) % wheel.length];
  };
  return { now: show(step), next: show(step + 1), fall: s / TURN - step };
}

/** How long the slowest line of a board takes to turn over, in seconds. */
const ALL_OVER = 2.8;

/** When a cut has the flaps in hand: from here on the way in, and up to here on the way out. After that they are all blank, or hidden. */
const [HANDED, BLANK] = [0.7, 0.2];

export const flaps: Painting<FlapData, FlapLay> = {
  // Never the counts (see below).
  cuts: (was, now, d) => !d.count && (was.into !== now.into ? Math.max(was.into, now.into) >= HANDED : Math.min(was.out, now.out) < BLANK),
  lay({ w, h }, d, was) {
    const cols = Math.max(1, d.cols);
    const rows = Math.max(1, d.rows.length);
    const cw = (w + GAP) / cols;
    const ch = h / rows;
    const cells = d.rows.flatMap((row, r) => {
      const letters = [...row];
      return Array.from({ length: cols }, (_, k) => ({ ch: letters[k] ?? ' ', was: ' ', x: k * cw, y: r * ch, i: r * cols + k }));
    });
    if (was && was.cells.length === cells.length) cells.forEach((c, i) => (c.was = was.cells[i].ch));
    const nudge = d.nudge ?? 0;
    const same = cells.every((c) => c.ch === c.was);
    return { cells, nudge, fidget: same && !!was && (was.nudge !== nudge || was.fidget), w: cw - GAP, h: ch - 3 };
  },
  paint(x: Ctx, _size: Size, l: FlapLay, m: Moment, d: FlapData): Again {
    const c = m.colours;
    // A cut turns the titles over at its own pace, on the way in and to blanks on the way out. Never the counts:
    // somebody may stop half way, and a figure on its way to another one is a wrong figure.
    const cutting = !m.still && !d.count;
    if (cutting && m.into < HANDED) return false;
    const due = cutting && m.into < 1 ? clamp((m.into - 0.79) / 0.18) * ALL_OVER : LONG;
    const gone = cutting && m.out > 0 ? clamp(m.out / BLANK) * ALL_OVER : 0;
    const half = l.h / 2;
    const figure = (i: number) => !!d.count || !!d.figures?.some(([from, to]) => i >= from && i < to);
    const upper = fade(c.cream, 0.17);
    const lower = fade(c.cream, 0.11);
    const bare = fade(c.cream, 0.05);
    x.textAlign = 'center';
    x.textBaseline = 'middle';
    x.font = `600 ${Math.round(Math.min(l.w * 1.4, l.h * 0.84))}px ${d.face}`;
    // All the boxes, then all the letters, then all the slits: a graphics card draws a run of one thing in one go.
    // One that has turned to nothing is as dark as one that never had anything on it.
    const blank = (cell: Cell) => cell.ch === ' ' && (cell.was === ' ' || m.still || m.changed > 4);
    for (const [colour, at] of [[upper, 0], [lower, half + 0.75]] as const) {
      x.fillStyle = colour;
      for (const cell of l.cells) if (!blank(cell)) x.fillRect(cell.x, cell.y + at, l.w, half - 0.75);
    }
    x.fillStyle = bare;
    for (const cell of l.cells) if (blank(cell)) for (const at of [0, half + 0.75]) x.fillRect(cell.x, cell.y + at, l.w, half - 0.75);
    const slits: Cell[] = [];
    let turning = false;
    for (const cell of l.cells) {
      if (blank(cell)) continue;
      const turns = 5 + Math.floor(noise(cell.i, 3) * 6);
      const inRow = cell.i % d.cols;
      let s = 1000;
      let from = ' ';
      let ch = cell.ch;
      if (gone) {
        s = gone - d.line * 0.16 - inRow * 0.022 - noise(cell.i) * 0.12;
        [from, ch] = [ch, ' '];
      } else if (due < LONG) s = Math.min(m.age, due) - d.line * 0.16 - inRow * 0.022 - noise(cell.i) * 0.12;
      else if (!m.still && m.changed < 4) {
        if (cell.ch !== cell.was) {
          s = m.changed - inRow * 0.012;
          from = cell.was;
        }
        else if (l.fidget && m.changed > inRow * 0.026 && !figure(cell.i)) {
          s = m.changed - inRow * 0.026;
          from = cell.ch;
        }
      } else if (!m.still && m.age < 5) s = m.age - d.line * 0.16 - inRow * 0.022 - noise(cell.i) * 0.12;
      const f = flapAt(ch, from, cell.i, s, turns);
      if (f.fall < 1 || s < turns * TURN) turning = true;
      x.fillStyle = figure(cell.i) ? c.orange : c.cream;
      if (flap(x, cell, l, f, half)) slits.push(cell);
    }
    x.fillStyle = c.ink;
    for (const cell of slits) x.fillRect(cell.x, cell.y + half - l.h * 0.0125, l.w, Math.max(0.8, l.h * 0.025));
    // Nothing more until it is nudged or says something else, so a board at rest costs nothing.
    return turning || m.age < 1 || (!m.still && m.changed < 0.2);
  },
};

/** One flap: the new letter's top half is behind, the old one's falls in front of it, and lands as the new bottom half. False if it is blank. */
function flap(x: Ctx, cell: Cell, l: FlapLay, f: { now: string; next: string; fall: number }, half: number): boolean {
  const X = cell.x + l.w / 2;
  const Y = cell.y + half;
  if (f.fall >= 1 || f.now === f.next) {
    if (f.now === ' ') return false;
    x.fillText(f.now, X, Y + l.h * 0.04);
    return true;
  }
  const squash = Math.max(0.05, Math.abs(Math.cos(clamp(f.fall) * Math.PI)));
  // Not clipped to its box: a letter is smaller than that, and hundreds of clips a frame are what a board costs.
  x.save();
  x.translate(X, Y);
  x.scale(1, squash);
  x.globalAlpha = 0.55 + 0.45 * squash;
  x.fillText(f.fall > 0.5 ? f.next : f.now, 0, l.h * 0.04);
  x.restore();
  return true;
}

export interface LampData {
  comments: number;
  /** The biggest argument on the board: it goes right across, and the others are to scale. */
  most: number;
  line: number;
  /** On the front page the board is out of sight for the first part of the cut that brings it, and the last of the one that takes it. */
  hides?: boolean;
}
/** What one lamp stands for, the same all down the board. */
export const lampWorth = (most: number, small: boolean): number => tally(most, lampCap(small)).per;

const lampSize = (pitch: number, h: number): number => Math.min(pitch * 0.36, h * 0.42);

/** A lamp for every so many comments, coming on from the left, and then a light that keeps running along them. */
export const lamps: Painting<LampData, { lit: number; all: number; pitch: number }> = {
  lay({ w }, d, _was, m) {
    const per = lampWorth(d.most, m.small);
    const longest = Math.max(1, Math.ceil(whole(d.most) / per));
    const pitch = Math.min(w / longest, m.small ? 14 : 26);
    return { lit: Math.min(longest, Math.ceil(whole(d.comments) / per)), all: Math.min(400, Math.floor(w / pitch + 0.01)), pitch };
  },
  // Every lamp that is lit.
  mark: ({ w, h }, l) => {
    const r = lampSize(l.pitch, h);
    return { x: 0, y: 0, w, h, spots: Array.from({ length: l.lit }, (_, i) => ({ x: (i + 0.5) * l.pitch - r, y: h / 2 - r, w: r * 2, h: r * 2 })) };
  },
  paint(x: Ctx, { h }: Size, l, m: Moment, d: LampData): Again {
    const c = m.colours;
    const r = lampSize(l.pitch, h);
    const on = m.still ? l.lit : clamp((m.age - 0.5 - d.line * 0.16) / 1.6) * l.lit;
    // Every row's light starts in its own place, or they would march.
    const run = m.still || m.age < 3 ? -99 : ((m.t * 34 + d.line * 41) % (l.lit + 26)) - 4;
    const dots = (colour: string, from: number, to: number, size: number) => {
      x.fillStyle = colour;
      x.beginPath();
      for (let i = Math.max(0, Math.ceil(from)); i < to; i++) {
        const X = (i + 0.5) * l.pitch;
        x.moveTo(X + size, h / 2);
        x.arc(X, h / 2, size, 0, 7);
      }
      x.fill();
    };
    dots(fade(c.cream, 0.13), on, l.all, r * 0.8);
    dots(c.orange, 0, on, r);
    dots(c.paper, run - 3, Math.min(on, run + 1), r * 1.25);
    if (d.hides && (m.into < 0.7 || m.out > 0.55)) return 'rare';
    return m.age < 3 ? true : l.lit ? 'calm' : false;
  },
};
