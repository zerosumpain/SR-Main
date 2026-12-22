/** The four dials at the foot of /now: how often each kind of figure can change, each hand at its true speed. */
import type { Again, Ctx, Moment, Painting, Size } from './clock';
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

const TICKS = { poll: 30, every: 5, day: 24 } as const;

export const dial: Painting<DialData> = {
  paint(x: Ctx, size: Size, _lay: null, m: Moment, d: DialData): Again {
    const R = Math.min(size.w, size.h) / 2 - 2;
    if (R <= 0) return false;
    const c = m.colours;
    if (d.kind === 'once') return shutter(x, size, R, m);
    const open = m.still ? 1 : easeOut(m.age / 0.9);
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
      x.arc(0, 0, R * open, -Math.PI / 2, -Math.PI / 2 + hand * open * Math.PI * 2);
      x.fill();
    }
    x.fillStyle = c.ground;
    const n = TICKS[d.kind];
    for (let i = 0; i < n; i++) {
      x.save();
      x.rotate((i / n) * Math.PI * 2);
      x.fillRect(-1.5, -R * open, 3, R * (i % (n > 10 ? 6 : 1) === 0 ? 0.2 : 0.1));
      x.restore();
    }
    if (hand !== null) {
      x.save();
      x.rotate(hand * open * Math.PI * 2);
      x.fillStyle = c.text;
      x.fillRect(-R * 0.035, -R * 0.94, R * 0.07, R * 0.94);
      x.restore();
    }
    x.fillStyle = c.text;
    x.beginPath();
    x.arc(0, 0, R * 0.1, 0, 7);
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
function shutter(x: Ctx, size: Size, R: number, m: Moment): Again {
  const c = m.colours;
  const gap = R * 0.56 * (m.still ? 1 : aperture(m.age));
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
  x.lineWidth = Math.max(2, R * 0.024);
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
