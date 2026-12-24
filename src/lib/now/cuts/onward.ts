/**
 * The front page carries on by itself. Somebody scrolls down and stops; after
 * WAIT the page goes on to the next poster, gives it STAND, and goes on again,
 * until the doors at the end. Any scroll, press or key stops it, and only
 * scrolling down starts it again: scrolling up is how a reader says no.
 *
 * Sums only, as in ./tracks: this says where the page should be, and
 * ../stack.ts puts it there. It counts in posters and shares of them, never in
 * pixels, so the page may change shape under it.
 */
import { clamp } from '../maths';
import { foots, leaves, whereAt, type Stop } from './tracks';

/** John's own numbers (2026-12-24), in seconds: still for this long and it carries on, and this long on every poster after that. */
export const WAIT = 2;
export const STAND = 5;
/** Nothing is said of it until the page has been still this long, or it would flicker all through a scroll. */
const STILL = 0.3;
/** One cut, from the first of it to the last. */
export const CROSS = 2.4;
/** A window's height of a tall poster goes by in this. */
const READ = 3;
/** This much taller than the window (a share of it) and a poster gets no longer than any other. */
const NEARLY = 0.25;

type Leg =
  | { kind: 'wait'; t: number }
  /** On poster `i`, scrolled from `down` (a share of what is over) to its foot between `goes` and `goes + pan`. */
  | { kind: 'stand'; i: number; t: number; lasts: number; down: number; goes: number; pan: number }
  | { kind: 'cross'; i: number; t: number; p: number };

/** What the page's indicator says: which poster is next (one past the last is the doors), and how much of the wait is over. */
export interface Due {
  next: number;
  share: number;
}

const smooth = (t: number): number => t * t * (3 - 2 * t);
/** Sets off and lands gently, without crawling at either end: the cut has a soft landing of its own. */
const across = (t: number): number => (t + smooth(t)) / 2;

export class Onward {
  #leg: Leg | null = null;
  due: Due | null = null;

  get on(): boolean {
    return this.#leg !== null;
  }
  /** The reader has scrolled. */
  scrolled(down: boolean): void {
    this.#leg = down ? { kind: 'wait', t: 0 } : null;
    this.due = null;
  }
  stop(): void {
    this.#leg = this.due = null;
  }

  /**
   * One frame, `dt` seconds after the last, with the page at `y`. Where to put
   * it, or null to leave it alone. `settled` is that the drawing has caught up:
   * a poster's time begins when all of it is there. `end` is as far as the doors.
   */
  step(dt: number, y: number, stops: readonly Stop[], view: number, end: number, settled: boolean): number | null {
    const last = stops.length - 1;
    if (!this.#leg || last < 1) return this.#nothing();
    if (this.#leg.kind === 'wait') {
      // Above the wall is my desk, and past the last poster is the foot of the page: neither is for hurrying anybody off.
      if (y < stops[0].at - 1 || y > foots(stops[last]) + 1) return this.#nothing();
      const { i, p } = whereAt(y, stops);
      this.#leg.t += dt;
      this.due = this.#leg.t < STILL ? null : { next: i + 1, share: clamp(this.#leg.t / WAIT) };
      if (this.#leg.t < WAIT) return null;
      const s = stops[i];
      const down = s.over ? clamp((y - s.at - s.head) / s.over) : 1;
      const left = s.over * (1 - down);
      if (p || left <= 1) this.#leg = { kind: 'cross', i, t: 0, p };
      else {
        // The rest of a tall one first, and time to read what has come up if that was much.
        const pan = Math.max(0.6, (left / view) * READ);
        this.#leg = { kind: 'stand', i, t: 0, lasts: pan + (left > NEARLY * view ? WAIT : 0), down, goes: 0, pan };
      }
    }
    const leg = this.#leg;
    const s = stops[leg.i];
    if (!s) return this.#nothing();
    if (leg.kind === 'stand') {
      if (settled) leg.t += dt;
      this.due = { next: leg.i + 1, share: clamp(leg.t / leg.lasts) };
      if (leg.t >= leg.lasts) this.#leg = { kind: 'cross', i: leg.i, t: 0, p: 0 };
      // Not until it is all there: a tall one would move off with its opening half drawn.
      if (!leg.t) return null;
      return s.at + s.head + s.over * (leg.down + (1 - leg.down) * smooth(clamp((leg.t - leg.goes) / leg.pan)));
    }
    this.due = null;
    leg.t += dt / Math.max(0.5, CROSS * (1 - leg.p));
    const at = leg.p + (1 - leg.p) * across(clamp(leg.t));
    if (leg.i === last) {
      if (leg.t >= 1) this.stop();
      return foots(s) + at * Math.max(0, end - foots(s));
    }
    if (leg.t < 1) return leaves(s) + at * s.cut;
    const next = stops[leg.i + 1];
    const more = next.over / view;
    const lasts = STAND * (1 + Math.max(0, more - NEARLY));
    const pan = next.over > 1 ? clamp(more * READ, 0.6, lasts * 0.6) : 1;
    this.#leg = { kind: 'stand', i: leg.i + 1, t: 0, lasts, down: 0, goes: (lasts - pan) / 2, pan };
    this.due = { next: leg.i + 2, share: 0 };
    return next.at;
  }
  #nothing(): null {
    this.stop();
    return null;
  }
}
