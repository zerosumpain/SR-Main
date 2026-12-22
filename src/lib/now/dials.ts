/** The four dials at the foot of /now: how often each kind of figure can change, each hand at its true speed. */
import type { Again, Ctx, Moment, Painting, Size } from './clock';
import { smooth, span } from './cuts/cut';
import { bump, easeOut } from './maths';
import { filled, type RingData } from './ring';

export type DialData =
  /** Round once between checks, driven by the real poll. */
  | { kind: 'poll'; next: RingData['next'] }
  /** Round once in this many milliseconds. */
  | { kind: 'every'; ms: number }
  /** A 24-hour face with midnight in London at the top. */
  | { kind: 'day' }
  /** Read once, then left alone: a shutter that went off when the page opened. */
  | { kind: 'once' };

const londonParts = new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23', timeZone: 'Europe/London' });
/** How much of the London day has gone, 0..1. */
export function dayGone(at: Date): number {
  const [h, m, s] = londonParts.format(at).split(':').map(Number);
  return (h * 3600 + m * 60 + s) / 86_400;
}

/** Where the hand points, 0..1 from the top; null for a dial with no hand. */
export function handAt(d: DialData, now: number, wall: number): number | null {
  if (d.kind === 'once') return null;
  if (d.kind === 'poll') return filled(d.next, now) % 1;
  return d.kind === 'day' ? dayGone(new Date(wall)) : (wall % d.ms) / d.ms;
}

const TICKS = { poll: 30, every: 5, day: 24, once: 0 } as const;
/** The four of them in the order they stand in, for the cuts that make them out of a heart or a sun. */
export const DIALS = ['poll', 'every', 'day', 'once'] as const;
/** Every tick of a dial: which way it points, and how long it is as a part of the dial. */
export const ticksOf = (kind: DialData['kind']): { a: number; long: number }[] =>
  Array.from({ length: TICKS[kind] }, (_, i) => ({ a: (i / TICKS[kind]) * Math.PI * 2 - Math.PI / 2, long: i % (TICKS[kind] > 10 ? 6 : 1) === 0 ? 0.2 : 0.1 }));
/** How much of the cut into the small print has gone by when the dials are discs in their places. From there they draw themselves. */
export const DIALS_DOWN = 0.86;

interface DialLay {
  /** A cut put it there, so it need not open by itself as well. */
  came: boolean;
}

export const dial: Painting<DialData, DialLay | null> = {
  cuts: true,
  lay: (_size, _d, was) => was ?? { came: false },
  mark: ({ w, h }) => {
    const R = Math.max(0, Math.min(w, h) / 2 - 2);
    return { x: w / 2 - R, y: h / 2 - R, w: R * 2, h: R * 2 };
  },
  paint(x: Ctx, size: Size, lay: DialLay | null, m: Moment, d: DialData): Again {
    const R = Math.min(size.w, size.h) / 2 - 2;
    if (R <= 0) return false;
    const c = m.colours;
    if (lay && m.into > 0 && m.into < 1) lay.came = true;
    const came = !m.still && !!lay?.came;
    if (came && m.into < DIALS_DOWN) return false;
    /** How far the hand, or the shutter, has got in opening. */
    const shown = came ? smooth(span(m.into, DIALS_DOWN, 1)) : null;
    if (d.kind === 'once') return shutter(x, size, R, m, shown);
    const open = m.still || came ? 1 : easeOut(m.age / 0.9);
    const swept = shown ?? open;
    x.save();
    x.translate(size.w / 2, size.h / 2);
    x.fillStyle = c.orange;
    x.beginPath();
    x.arc(0, 0, R * open, 0, 7);
    x.fill();
    const hand = handAt(d, m.now, Date.now());
    if (hand !== null) {
      // The part of the round already gone is the darker slice.
      x.fillStyle = c.burnt;
      x.beginPath();
      x.moveTo(0, 0);
      x.arc(0, 0, R * open, -Math.PI / 2, -Math.PI / 2 + hand * swept * Math.PI * 2);
      x.fill();
    }
    x.fillStyle = c.ground;
    for (const { a, long } of ticksOf(d.kind)) {
      x.save();
      x.rotate(a + Math.PI / 2);
      x.fillRect(-1.5, -R * open, 3, R * long);
      x.restore();
    }
    if (hand !== null) {
      x.save();
      x.rotate(hand * swept * Math.PI * 2);
      x.fillStyle = c.text;
      const long = shown === null ? 1 : shown;
      x.fillRect(-R * 0.035, -R * 0.94 * long, R * 0.07, R * 0.94 * long);
      x.restore();
    }
    x.fillStyle = c.text;
    x.beginPath();
    x.arc(0, 0, R * 0.1 * (shown ?? 1), 0, 7);
    x.fill();
    x.restore();
    return m.age < 1 ? true : 'calm';
  },
};

const BLADES = 7;
/** Seconds after it comes on screen that the shutter goes. */
const SNAP = 1.5;
/** How open the shutter is, 0..1: shut for a moment as it goes off, and open ever after. */
export const aperture = (age: number): number => easeOut(age / 0.9) * (1 - bump(age - SNAP, 0.13));

/** A camera that has already taken its picture: the blades snap once and then stay as they are. */
function shutter(x: Ctx, size: Size, R: number, m: Moment, shown: number | null): Again {
  const c = m.colours;
  const gap = R * 0.56 * (m.still ? 1 : shown === null ? aperture(m.age) : shown * aperture(Math.max(0.9, m.age)));
  x.save();
  x.translate(size.w / 2, size.h / 2);
  x.fillStyle = c.orange;
  x.beginPath();
  x.arc(0, 0, R, 0, 7);
  x.fill();
  // Each blade's edge runs along one side of the opening and on out to the rim.
  const corner = (k: number) => [Math.cos((k / BLADES) * Math.PI * 2) * gap, Math.sin((k / BLADES) * Math.PI * 2) * gap] as const;
  x.fillStyle = c.ground;
  x.beginPath();
  for (let k = 0; k < BLADES; k++) x.lineTo(...corner(k));
  x.fill();
  x.strokeStyle = c.ground;
  x.lineWidth = Math.max(2, R * 0.024) * (shown ?? 1);
  x.beginPath();
  for (let k = 0; k < BLADES; k++) {
    const [ax, ay] = corner(k);
    const a = (k / BLADES) * Math.PI * 2 + 1.05;
    x.moveTo(ax, ay);
    x.lineTo(Math.cos(a) * R, Math.sin(a) * R);
  }
  x.stroke();
  x.fillStyle = c.text;
  x.beginPath();
  x.arc(0, 0, Math.min(gap, R * 0.1), 0, 7);
  x.fill();
  x.restore();
  return m.age < SNAP + 1;
}
