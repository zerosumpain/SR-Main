// motion.ts — what the study's drawings need to know before they move.
//
// The server renders every drawing in its finished state, and movement is only ever added
// once the page is running in a browser. A reader who has asked the system for reduced motion
// gets the finished state and nothing else. Loops are plain CSS keyframes in the components;
// the wall (components/kit/Wall.svelte) stops them for reduced motion and for "Hold still".
//
// No animation library: adding any dependency re-runs the production audit, and an unfixable
// transitive advisory once blocked the whole release.

import { prefersReducedMotion } from 'svelte/motion';

/** True when the reader has asked for reduced motion. Read at call time, not import time. */
export const still = (): boolean => prefersReducedMotion.current;

/**
 * Call `enter` when the element comes into view. If `enter` returns a function, it is called
 * when the element leaves again. Returns a stop function. `amount` is the share of the
 * element that must be visible.
 */
export function inView(el: Element, enter: () => void | (() => void), { amount = 0 }: { amount?: number } = {}): () => void {
  let leave: void | (() => void);
  const io = new IntersectionObserver((entries) => {
    for (const e of entries) {
      if (e.isIntersecting) { if (!leave) leave = enter() ?? undefined; }
      else if (leave) { leave(); leave = undefined; }
    }
  }, { threshold: Math.min(Math.max(amount, 0), 1) });
  io.observe(el);
  return () => { io.disconnect(); if (leave) leave(); };
}
