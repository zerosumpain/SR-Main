/**
 * 28 days of releases on punched paper: a column a day, a hole a release, and
 * the poster showing through. A reader goes along it, a day a second, and the
 * pointer takes over from it.
 */
import { disc, mix, tag } from './brush';
import type { Again, Ctx, Moment, Painting, Size } from './clock';
import { clamp, easeOut, noise, overshoot, tally, whole } from './maths';

export interface Day {
  date: string;
  count: number;
}
const MOST = 14;
/** What one hole stands for, so the busiest day still fits on the tape. */
export const perHole = (days: readonly Day[]): number => tally(Math.max(0, ...days.map((d) => whole(d.count))), MOST).per;
const dayWords = (iso: string): string => {
  const at = new Date(`${iso}T12:00:00Z`);
  return Number.isNaN(at.getTime()) ? iso : at.toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' });
};

/** Which day the reader is over at `t`, moving on quickly and then waiting. */
export function reading(t: number, days: number): number {
  if (days < 1) return 0;
  const step = Math.floor(t);
  const on = easeOut((t - step) / 0.35);
  const [from, to] = [step % days, (step + 1) % days];
  return to < from ? (on < 0.5 ? from : to) : from + (to - from) * on;
}

/** The torn top edge of it, in parts of a hundred: across the poster, and down a strip ten pixels high. */
export const TORN: readonly (readonly [number, number])[] = [[0, 40], [4, 0], [9, 60], [15, 10], [22, 55], [29, 5], [35, 60], [42, 20], [48, 70], [55, 10], [61, 50], [68, 0], [74, 60], [81, 15], [87, 65], [93, 5], [100, 50]];
const HEAD = 34;
/** Where the holes are, in a tape this big. The busiest day fills it, unless it was hardly busy at all. */
function punched({ w, h }: Size, days: readonly Day[], per: number) {
  const holesIn = (d: Day) => Math.min(MOST, Math.ceil(whole(d.count) / per));
  const cell = w / Math.max(1, days.length);
  const foot = h - 24;
  const pitch = (foot - HEAD - 22) / Math.max(4, ...days.map(holesIn));
  return { cell, foot, holesIn, pitch, r: Math.min(cell * 0.4, pitch * 0.43) };
}

export const tape: Painting<Day[], { per: number; words: string[] }> = {
  // Every hole, today's last.
  mark: (size, { per }, days) => {
    const { cell, foot, holesIn, pitch, r } = punched(size, days, per);
    return { x: 0, y: 0, ...size, spots: days.flatMap((d, i) => Array.from({ length: holesIn(d) }, (_, k) => ({ x: (i + 0.5) * cell - r, y: foot - 3 - (k + 0.5) * pitch - r, w: r * 2, h: r * 2 }))) };
  },
  lay: (_size, days) => ({ per: perHole(days), words: days.map((d) => `${dayWords(d.date)}: ${whole(d.count).toLocaleString('en-GB')}`) }),
  paint(x: Ctx, size: Size, lay: { per: number; words: string[] }, m: Moment, days: Day[]): Again {
    const { w, h } = size;
    const c = m.colours;
    if (!days.length) return false;
    // The cut out of here has a drawing of it in front by now (./cuts/released).
    if (m.out > 0.2) return 'calm';
    const { cell, foot, holesIn, pitch, r } = punched(size, days, lay.per);
    const at = m.at ? clamp(Math.floor(m.at.x / cell), 0, days.length - 1) : m.still || m.age < 2.4 ? days.length - 1 : reading(m.age - 2.4, days.length);
    const over = Math.round(at);
    // The reader: a window over one day.
    const X = (at + 0.5) * cell;
    x.fillStyle = c.ink;
    x.fillRect(X - cell / 2, HEAD - 5, cell, h - HEAD + 5);
    days.forEach((d, i) => {
      const middle = (i + 0.5) * cell;
      const lit = clamp(1 - Math.abs(at - i) * 1.4);
      // The square ones along both edges are what a tape is pulled by. They count nothing, so they don't look like the others.
      x.strokeStyle = mix(c.paper, c.ink, lit > 0.5 ? 0.62 : 0.34);
      x.lineWidth = 1.4;
      const s = Math.min(6, cell * 0.4);
      for (const Y of [HEAD + 4, h - 12]) x.strokeRect(middle - s / 2, Y, s, s);
      const holes = holesIn(d);
      for (let k = 0; k < holes; k++) {
        const q = m.still ? 1 : overshoot((m.age - i * 0.045 - k * 0.03) / 0.4);
        const jump = lit * (m.still ? 0 : 0.16);
        x.fillStyle = lit > 0.5 ? c.cream : i === days.length - 1 ? c.burnt : c.orange;
        disc(x, middle, foot - 3 - (k + 0.5) * pitch, r * q * (1 + jump));
      }
      // The bits that fall out as it is punched.
      if (!m.still && m.age < 2.6 && holes) {
        const fall = (m.age - i * 0.045) / 0.8;
        if (fall > 0 && fall < 1) {
          x.fillStyle = c.paper;
          x.globalAlpha = 1 - fall;
          for (let k = 0; k < 2; k++) disc(x, middle + (noise(i, k) - 0.5) * 60 * fall, foot - 20 + fall * fall * 40, r * 0.5);
          x.globalAlpha = 1;
        }
      }
    });
    tag(x, lay.words[over] ?? '', X, 0, w, { block: c.ink, words: c.cream });
    return m.age < 2.4 ? true : 'calm';
  },
};
