/**
 * A disc that beats at the last heart rate the watch sent, and today's steps
 * walking round it. Each beat sends a ring outwards, and the footprints hop
 * as it goes under them.
 */
import { disc } from './brush';
import type { Again, Ctx, Moment, Painting, Size } from './clock';
import { curve } from './cuts/cut';
import { bump, clamp, lerp, overshoot, tally, whole } from './maths';

export interface BodyData {
  /** Only ever a fresh reading; null for none, whatever the reason. */
  bpm: number | null;
  steps: number | null;
}
const STEPS_EACH = 100;
/** Once round is this many prints, so 10,000 steps while a print is 100. */
export const ROUND = 100;
/** Two times round, then each print starts to stand for more. */
export function prints(steps: number | null): { per: number; marks: number } {
  const all = Math.ceil(whole(steps) / STEPS_EACH);
  const { per, marks } = tally(all, ROUND * 2);
  return { per: per * STEPS_EACH, marks };
}
/** Of the whole drawing: the disc's edge, and the two times round. */
const DISC = 0.56;
const LANES = [0.755, 0.905];
const PRINT = 0.0165;
/** Which way round print `i` is, which lane it is in, and which foot it is. */
const printAt = (i: number) => ({ a: ((i % ROUND) / ROUND) * Math.PI * 2 - Math.PI / 2 + 0.03, lane: LANES[Math.min(LANES.length - 1, Math.floor(i / ROUND))], side: i % 2 ? 1 : -1 });

/** The squeeze and the smaller one after it, 0..1 through one beat. */
export const pulseAt = (phase: number): number => bump(phase - 0.09, 0.055) + 0.55 * bump(phase - 0.29, 0.06);

export const body: Painting<BodyData, { marks: number }> = {
  // The disc, and every footprint. With no reading it is only an outline, and says so by bringing one.
  mark: (size, lay, d) => {
    const R = Math.max(0, Math.min(size.w, size.h) / 2 - 2);
    const r = R * DISC;
    const s = R * PRINT;
    const spots = Array.from({ length: lay.marks }, (_, i) => {
      const { a, lane, side } = printAt(i);
      const out = R * (lane + side * 0.026);
      return { x: size.w / 2 + Math.cos(a) * out - s, y: size.h / 2 + Math.sin(a) * out - s, w: s * 2, h: s * 2 };
    });
    return { x: size.w / 2 - r, y: size.h / 2 - r, w: r * 2, h: r * 2, spots, ...(d.bpm === null && { lines: [curve(size.w / 2, size.h / 2, r, r)] }) };
  },
  lay: (_size, d) => ({ marks: prints(d.steps).marks }),
  paint(x: Ctx, size: Size, lay: { marks: number }, m: Moment, d: BodyData): Again {
    const c = m.colours;
    const R = Math.min(size.w, size.h) / 2 - 2;
    if (R <= 0) return false;
    const rate = d.bpm === null ? null : clamp(d.bpm, 25, 230);
    const phase = rate === null || m.still ? 0.6 : ((m.t * rate) / 60) % 1;
    const alive = rate !== null && !m.still;
    x.save();
    x.translate(size.w / 2, size.h / 2);

    // The path the prints go round, so an early start still looks like the beginning of something.
    x.strokeStyle = c.line;
    x.lineWidth = 1.5;
    for (const [i, lane] of LANES.entries()) {
      if (i && lay.marks <= ROUND) break;
      x.beginPath();
      x.arc(0, 0, R * lane, 0, Math.PI * 2);
      x.stroke();
    }
    if (rate === null) {
      x.strokeStyle = c.soft;
      x.lineWidth = 3;
      x.setLineDash([12, 12]);
      x.lineDashOffset = m.still ? 0 : -m.t * 8;
      x.beginPath();
      x.arc(0, 0, R * DISC, 0, Math.PI * 2);
      x.stroke();
      x.setLineDash([]);
    } else {
      for (const back of [0, 1]) {
        const q = (phase + back) / 2;
        if (!alive) break;
        x.strokeStyle = c.orange;
        x.globalAlpha = 0.85 * (1 - q) ** 1.6;
        x.lineWidth = lerp(R * 0.03, 1, q);
        x.beginPath();
        x.arc(0, 0, R * lerp(DISC, 1.04, q), 0, Math.PI * 2);
        x.stroke();
      }
      x.globalAlpha = 1;
      const swell = alive ? pulseAt(phase) : 0;
      x.fillStyle = c.orange;
      disc(x, 0, 0, R * (DISC * (1 + swell * 0.055)));
      x.strokeStyle = c.ink;
      x.globalAlpha = 0.16;
      x.lineWidth = 2;
      x.beginPath();
      x.arc(0, 0, R * (DISC - 0.03) * (1 + swell * 0.075), 0, Math.PI * 2);
      x.stroke();
      x.globalAlpha = 1;
    }

    const size1 = R * PRINT;
    for (let i = 0; i < lay.marks; i++) {
      const { a, lane, side } = printAt(i);
      const q = m.still ? 1 : overshoot((m.age - 0.2 - i * Math.min(0.018, 2.4 / lay.marks)) / 0.35);
      if (q <= 0) break;
      const hop = alive ? [0, 1].reduce((s, back) => s + bump(lane - lerp(DISC, 1.04, (phase + back) / 2), 0.035) * (1 - (phase + back) / 2), 0) : 0;
      const r = R * (lane + side * 0.026 + hop * 0.03);
      x.save();
      x.rotate(a);
      x.translate(r, 0);
      x.rotate(side * -0.12);
      x.scale(q * (1 + hop * 0.25), q * (1 + hop * 0.25));
      x.fillStyle = hop > 0.3 ? c.mark : c.text;
      print(x, size1, side);
      x.restore();
    }
    x.restore();
    return m.age < 3 || alive ? true : 'calm';
  },
};

/** One shoe, toes towards where it is going (down the canvas, before it is turned). */
function print(x: Ctx, s: number, side: number): void {
  x.beginPath();
  x.ellipse(0, s * 0.55, s * 0.78, s * 1.1, 0, 0, Math.PI * 2);
  x.fill();
  x.beginPath();
  x.ellipse(side * s * 0.12, -s * 1.05, s * 0.56, s * 0.46, 0, 0, Math.PI * 2);
  x.fill();
}
