/**
 * The news as a record: the slips round the rim, one a story, and the tongue
 * they flick as they go by, like the comb in a music box. The disc under them
 * is SVG and turns by itself (NewsRecord.svelte); this is only the part that
 * reacts. One turn a minute, and a turn stands for a day.
 */
import type { Again, Ctx, Moment, Painting, Size } from './clock';
import type { Box } from './cuts/cut';
import { bump, clamp, easeOut, overshoot, tally } from './maths';

export const SLIP_CAP = 420;
export const GROOVE_CAP = 40;
export const SOURCE_CAP = 48;
export const TURN_S = 60;

/** The canvas is this much wider than the disc, so the tongue has somewhere to stand. */
export const RIM_ROOM = 1.24;
interface RimLay {
  slips: number;
  had: number;
  c: number;
  /** Where a slip starts and how far it sticks out. */
  from: number;
  long: number;
}
const TAU = Math.PI * 2;
/** Angles from -PI to PI, so "how far from the tongue" is never the long way round. */
export const turnTo = (a: number): number => a - TAU * Math.round(a / TAU);

/** Radii of the grooves, inside to outside, for a disc 1000 across. */
export const grooves = (kept: number, cap = GROOVE_CAP): { per: number; radii: number[] } => {
  const { per, marks } = tally(kept, cap);
  return { per, radii: Array.from({ length: marks }, (_, i) => Math.round((marks === 1 ? 265 : 152 + (228 * i) / (marks - 1)) * 10) / 10) };
};
/** The holes in the middle, one a source: a ring of them, or two rings once one is full. */
export function sourceDots(feeds: number): { per: number; r: number; dots: { x: number; y: number }[] } {
  const { per, marks } = tally(feeds, SOURCE_CAP);
  const inner = marks > 26 ? Math.floor(marks * 0.4) : 0;
  const ringOf = (n: number, radius: number) => Array.from({ length: n }, (_, i) => ({ x: Math.round(Math.cos((i / n) * TAU) * radius * 10) / 10, y: Math.round(Math.sin((i / n) * TAU) * radius * 10) / 10 }));
  const outer = marks - inner;
  return { per, r: outer > 18 ? 9 : 13, dots: [...ringOf(outer, 102), ...ringOf(inner, 60)] };
}

/** `needle` is where the tongue sits, in radians clockwise from three: nine o'clock on a wide page, twelve on a phone. */
export const rim = (needle: number): Painting<number, RimLay> => ({
  lay({ w }, stories, was) {
    const { marks } = tally(stories, SLIP_CAP);
    const disc = w / RIM_ROOM;
    return { slips: marks, had: was?.slips ?? marks, c: w / 2, from: disc * 0.404, long: disc * 0.066 };
  },
  paint(x: Ctx, _size: Size, l: RimLay, m: Moment): Again {
    const c = m.colours;
    const turned = m.still ? 0 : -(m.t / TURN_S) * TAU;
    const fat = clamp((TAU * l.from) / Math.max(1, l.slips) * 0.62, 1.4, 12);
    let flick = 0;
    x.save();
    x.translate(l.c, l.c);
    for (let i = 0; i < l.slips; i++) {
      const a = turned + needle + ((i + 0.5) / l.slips) * TAU;
      const off = turnTo(a - needle);
      const q = m.still ? 1 : easeOut((m.age - (i / l.slips) * 1.1) / 0.6);
      if (q <= 0) continue;
      const isNew = i >= l.had;
      const fresh = isNew && !m.still ? overshoot((m.changed - (i - l.had) * 0.1) / 0.8) : 1;
      // It is pushed out as it goes under the tongue, then settles back.
      const hit = m.still ? 0 : off > 0 ? bump(off, 0.02) : bump(off, 0.11);
      flick = Math.max(flick, bump(off, Math.min(0.02, (TAU / l.slips) * 0.5)));
      const reach = m.at ? bump(Math.hypot(m.at.x - l.c - Math.cos(a) * (l.from + l.long), m.at.y - l.c - Math.sin(a) * (l.from + l.long)), 60) : 0;
      x.save();
      x.rotate(a);
      x.fillStyle = hit > 0.35 || (isNew && m.changed < 6) ? c.mark : c.text;
      x.fillRect(l.from + (1 - q) * l.long * 2.2, -fat / 2, l.long * q * fresh * (1 + hit * 0.34 + reach * 0.5), fat);
      x.restore();
    }
    // The tongue: springs back each time a slip lets go of it.
    x.rotate(needle);
    x.translate(l.from + l.long * 2.3, 0);
    x.rotate(-flick * 0.05);
    x.fillStyle = c.mark;
    x.beginPath();
    x.moveTo(-l.long * 1.04, -1.5);
    x.lineTo(l.long * 0.4, -5);
    x.lineTo(l.long * 0.4, 5);
    x.lineTo(-l.long * 1.04, 1.5);
    x.closePath();
    x.fill();
    x.beginPath();
    x.arc(l.long * 0.4, 0, l.long * 0.16, 0, TAU);
    x.fill();
    x.restore();
    // By then the label has grown over it.
    if (m.out > 0.5) return 'rare';
    return l.slips || m.age < 1 ? true : false;
  },
});

/** The label, and the hole in the middle of it, for a disc 1000 across. */
export const LABEL = 138;
export const SPINDLE = 16 / LABEL;
/** How far round the label is. By the clock on the wall, so that a cut can pick its holes up from wherever they have got to. */
export const labelTurn = (now: number): number => -((now / 1000 / TURN_S) % 1) * TAU;
export const label: Painting<number, Box[]> = {
  lay: ({ w }, feeds) => {
    const { r, dots } = sourceDots(feeds);
    const k = w / 2 / LABEL;
    return dots.map((d) => ({ x: w / 2 + (d.x - r) * k, y: w / 2 + (d.y - r) * k, w: r * 2 * k, h: r * 2 * k }));
  },
  paint(x: Ctx, { w }: Size, holes: Box[], m: Moment): Again {
    // Lifted: the next poster is its orange by then, and the cut looks after the holes.
    if (m.sheet) return 'calm';
    const c = m.colours;
    const dot = (X: number, Y: number, r: number) => {
      x.beginPath();
      x.arc(X, Y, r, 0, TAU);
      x.fill();
    };
    x.save();
    x.translate(w / 2, w / 2);
    x.rotate(m.still ? 0 : labelTurn(m.now));
    x.fillStyle = c.orange;
    dot(0, 0, w / 2);
    x.fillStyle = c.ink;
    for (const h of holes) dot(h.x + h.w / 2 - w / 2, h.y + h.h / 2 - w / 2, h.w / 2);
    x.fillStyle = c.ground;
    dot(0, 0, (w / 2) * SPINDLE);
    x.restore();
    return 'calm';
  },
  // As far round as they have got, so that the cut can deal each one the way it is already pointing.
  mark: ({ w, h }, holes) => {
    const turn = labelTurn(performance.now());
    const [co, si] = [Math.cos(turn), Math.sin(turn)];
    return {
      x: 0, y: 0, w, h,
      spots: holes.map((b) => {
        const [x, y] = [b.x + b.w / 2 - w / 2, b.y + b.h / 2 - w / 2];
        return { ...b, x: w / 2 + x * co - y * si - b.w / 2, y: w / 2 + x * si + y * co - b.h / 2 };
      }),
    };
  },
};
