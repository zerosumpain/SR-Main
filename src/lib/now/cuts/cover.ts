/**
 * Cover to crowd. The O is the way in: an orange disc opens in the hole, out
 * from under the dot that is you, fills it, and then pushes the ring, still
 * counting, off the edges of the window. The people in the hole are shoved to
 * the rim and go round it. Everything round the O is shoved straight away from
 * it: the name up, the letters to either side and the arrow down.
 */
import { circle, middle, reach, smooth, span, type Cut } from './cut';
import { HOLE, outerAt, RIM } from '../ring';

const push = (x: number, y: number): string => `translate(${Math.round(x)}px, ${Math.round(y)}px)`;

export const cover: Cut = {
  top: 'next',
  length: 1.1,
  words: { out: [0, 0.1] },
  look: (p, { from, view, small }) => {
    const { x, y } = middle(from);
    // The disc never quite touches the ring: the dots need somewhere to go.
    const room = (from.w / 2) * HOLE * RIM;
    // Even growth of the radius, from nothing. The window's edges see to it that the area is even too.
    const disc = p * Math.max(room * 1.5, reach(x, y, view) + 4);
    const k = Math.max(1, disc / room);
    // The arrow hangs from the outside of the ring, and the ring gets thinner as it goes.
    const shove = Math.max(0, (from.w / 2) * (k * outerAt(p) - 1));
    // On a phone the crowd stands below the window, and the O would open on nothing. So they get up to
    // look through it, and go down with its lower edge, always in sight, to where they belong. The sheets of paper
    // wait until they are past, or they would be all over their faces.
    const up = small ? view.h * 0.42 * smooth(span(p, 0, 0.25)) * (1 - smooth(span(p, 0.34, 0.92))) : 0;
    return {
      clip: p > 0.985 ? 'all' : circle(x, y, disc),
      lift: { x, y, k },
      parts: { over: { transform: push(0, -shove) }, before: { transform: push(-shove, 0) }, after: { transform: push(shove, 0) }, arrow: { transform: push(0, shove) }, hats: { transform: push(0, -up) }, ...(small && { sheets: { opacity: span(p, 0.8, 0.92) } }) },
    };
  },
};
