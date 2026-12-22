/** How fat the pipe is that turns into the page. The cut (./models) and the pipes it shoves aside ($lib/now/pipes) both read this. */
import { span, type Pt } from './cut';

/** Half of how fat it has to be to cover the view: a corner is the last thing its outer bends reach. */
export function far(corners: readonly Pt[], [a, b]: readonly [number, number], view: { w: number; h: number }): number {
  const [[x, top], [, y], [end]] = corners;
  return Math.max(Math.hypot(end + b, y + b) - b, Math.max(view.w - x, view.h - y) + a * 0.4, y, top) + 12;
}
/** It starts as a line down the middle of the pipe, which is its own colour. */
export const swollen = (p: number, most: number): number => most * span(p, 0.01, 0.97) ** 1.12;
