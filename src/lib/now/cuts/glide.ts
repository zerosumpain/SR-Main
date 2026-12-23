/**
 * What is drawn follows the scroll softly. The page itself scrolls as the
 * browser scrolls it; only how far a cut has got is smoothed, so one notch of a
 * mouse wheel is a movement and not a step.
 *
 * Both are counted in posters: 3.25 is a quarter of the way through the cut
 * from the fourth poster to the fifth. The rest between two cuts takes up no
 * room on this scale, so nothing is ever waited for.
 */
import { clamp } from '../maths';
import { foots, leaves, STEADY, whereAt, type Pace, type Stop } from './tracks';

/** Near enough to be there. A tenth of this moves nothing by a pixel. */
const THERE = 0.0008;

/**
 * How far behind the drawing may be. A poster that is taller than the view
 * starts to move `head` after its cut, and has to be all there by then. One that
 * fits stands still all through its rest, so its cut may still be finishing as
 * the next one begins. The other way up it is the same.
 */
export function limits(y: number, stops: readonly Stop[]): [least: number, most: number] {
  let [least, most] = [0, Math.max(0, stops.length - 1)];
  stops.forEach((s, k) => {
    const tall = s.over > 1 || !s.cut;
    const done = tall ? s.at + s.head : leaves(s) + s.cut / 2;
    if (k && y >= s.at) least = Math.max(least, k - 1 + clamp((y - s.at) / Math.max(1, done - s.at)));
    if (!s.cut) return;
    const back = tall || !k ? foots(s) : s.at - stops[k - 1].cut / 2;
    if (y <= leaves(s)) most = Math.min(most, k + clamp((y - back) / Math.max(1, leaves(s) - back)));
  });
  return [least, most];
}
export const wantedAt = (y: number, stops: readonly Stop[]): number => {
  const { i, p } = whereAt(y, stops);
  return i + p;
};

export class Glide {
  /** What is drawn. */
  at = 0;
  /** Follows the scroll, and is followed: two in a row start as gently as they stop, and neither can overshoot. */
  #lead = 0;
  /** At a keenness of 9 a notch is all but done in 0.65 s, at 15 in 0.4. Further behind than a cut it may go faster than `top`. */
  #pace: Pick<Pace, 'keen' | 'top'>;

  constructor(pace: Pick<Pace, 'keen' | 'top'> = STEADY) {
    this.#pace = pace;
  }

  jump(to: number): void {
    this.at = this.#lead = to;
  }
  /** One frame, `dt` seconds after the last. True until it is there. */
  step(want: number, [least, most]: readonly [number, number], dt: number): boolean {
    // Turned round: it stops at once, and never goes on away from where the scroll is.
    if ((this.#lead - this.at) * (want - this.at) < 0) this.#lead = this.at;
    // Or the scroll has come back between the two: the leader has gone too far already, and waits there.
    if ((this.#lead - want) * (this.at - want) < 0) this.#lead = want;
    const { keen, top } = this.#pace;
    const [a, l] = [this.at - want, this.#lead - want];
    const e = Math.exp(-keen * dt);
    const most1 = top * Math.max(1, Math.abs(a) * 2) * dt;
    const next = clamp(want + (a + l * keen * dt) * e, this.at - most1, this.at + most1);
    this.at = clamp(next, least, most);
    this.#lead = clamp(want + l * e, least, most);
    if (Math.abs(this.at - want) > THERE) return true;
    this.jump(want);
    return false;
  }
}
