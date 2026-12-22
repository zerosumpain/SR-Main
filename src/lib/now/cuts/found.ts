/**
 * Tab and find in page. A poster that is wholly out of sight is moved out of
 * the window, or the browser would take what is on it to be on screen and not
 * go to it. They are moved so that they lie one after another, as they would on
 * a plain page: then where the browser goes says which poster it was after.
 */
import { showInside, topOf, whereAt, leaves, type Stop } from './tracks';

/** Between two posters that are out of the way. */
const GAP = 60;
/** More than any margin a drawing is watched with, so one that is out of the way is never taken to be coming. */
const CLEAR = 100;

/** How far each poster is moved while those from `a` to `b` are in sight. `bar` is the height of the site bar. */
export function shiftsFor(a: number, b: number, stops: readonly Stop[], view: number, bar: number): number[] {
  const s = stops.map(() => 0);
  const high = (j: number) => view + stops[j].over;
  // Tops change at an even rate between these, so what holds at each holds between them.
  const ys = a === b ? [stops[a].at, stops[a].at + stops[a].head, leaves(stops[a])] : [leaves(stops[a]), stops[b].at];
  const top = (j: number, y: number) => topOf(j, y, stops);
  for (let j = b + 1; j < stops.length; j++) s[j] = Math.max(view + bar, ...ys.map((y) => top(j - 1, y) + s[j - 1] + high(j - 1) + GAP - top(j, y)));
  for (let j = a - 1; j >= 0; j--) s[j] = Math.min(-(high(j) + bar + CLEAR), ...ys.map((y) => top(j + 1, y) + s[j + 1] - high(j) - GAP - top(j, y)));
  return s.map(Math.round);
}

/**
 * Where the reader was meant to end up when the browser jumped to something by
 * itself (find in page, a text fragment). It puts the thing in the middle of the
 * window as if the posters were where they had been moved to, so the page has to
 * go on, or back, to where that poster is really shown. Null if there is nothing
 * to put right. `high` is the height of the window.
 */
export function landed(from: number, to: number, stops: readonly Stop[], view: number, bar: number, high: number): number | null {
  const { i, p } = whereAt(from, stops);
  const shift = shiftsFor(i, p ? i + 1 : i, stops, view, bar);
  const insides = stops.map((_, j) => to - from + high / 2 - bar - topOf(j, from, stops) - shift[j]);
  const off = (j: number) => Math.max(-insides[j], insides[j] - view - stops[j].over, 0);
  const j = stops.reduce((best, _, k) => (off(k) < off(best) ? k : best), i);
  if (off(j) > GAP) return null;
  const now = whereAt(to, stops);
  // Further down, or up, the poster that was already there.
  if (j === i && now.i === i && !now.p) return null;
  return showInside(stops[j], insides[j], view);
}
