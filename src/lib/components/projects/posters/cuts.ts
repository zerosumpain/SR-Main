// How each poster of the projects wall turns into the next: the next family's
// block, which stands at the foot of this one, grows until it is all there is.
// They are Cuts as the front page's are ($lib/now/cuts/cut): plain functions of
// how far the page has been scrolled.
import type { Cuts } from '$lib/now/cuts/choose';
import { circle, curve, lerp, middle, polys, reach, smooth, span, swell, type Cut } from '$lib/now/cuts/cut';
import { iris } from '$lib/now/cuts/plain';

/** The O drops out of the word, bounces on the floor, and opens. */
export const drop: Cut = {
  top: 'next',
  length: 1.15,
  look: (p, { from, view }) => {
    const r = from.w / 2;
    const { x, y } = middle(from);
    const floor = Math.max(y, view.h - r * 1.1);
    const fall = span(p, 0.04, 0.26);
    const hop = span(p, 0.26, 0.5);
    const at = fall < 1 ? lerp(y, floor, fall * fall) : floor - Math.sin(hop * Math.PI) * (floor - y) * 0.34;
    const roll = x + smooth(span(p, 0.2, 1)) * (view.w / 2 - x) * 0.5;
    return { clip: circle(roll, at, swell(r, reach(roll, at, view) + 2, span(p, 0.34, 1) ** 1.25)), parts: { o: { opacity: 0 } } };
  },
};

/** A wedge, growing from the point that is as far from all three of its sides. */
export const wedge: Cut = {
  top: 'next',
  look: (p, { from: d, view }) => {
    const slope = Math.hypot(d.w / 2, d.h);
    const inside = (d.w * d.h) / (d.w + 2 * slope);
    const [x, y] = [d.x + d.w / 2, d.y + d.h - inside];
    const k = swell(1, (reach(x, y, view) + 4) / inside, p);
    return { clip: polys([[[x, y - (d.h - inside) * k], [x + (d.w / 2) * k, y + inside * k], [x - (d.w / 2) * k, y + inside * k]]]) };
  },
};

/** What is cut out of the foot of an arch, as parts of its width. */
export const HOLE = 0.27;
/** An arch, whose opening goes out through the bottom of the window as it comes. */
export const arch: Cut = {
  top: 'next',
  look: (p, { from: d, view }) => {
    const q = smooth(p) ** 1.2;
    const [left, right] = [lerp(d.x, -2, q), lerp(d.x + d.w, view.w + 2, q)];
    const r = (right - left) * HOLE;
    const [top, foot] = [lerp(d.y, -2, q), lerp(d.y + d.h, view.h + r + 2, q)];
    return { clip: polys([[[left, top], [right, top], [right, foot], ...curve((left + right) / 2, foot, r, r, 1, 0.5, 24), [left, foot]]]) };
  },
};

/** By the pair, because a family with nothing in it isn't hung. */
export const WALL: Cuts = {
  'pj-top': drop,
  'pj-study>pj-game': iris(),
  'pj-study>pj-tool': wedge,
  'pj-study>pj-agent': arch,
  'pj-game>pj-tool': wedge,
  'pj-game>pj-agent': arch,
  'pj-tool>pj-agent': arch,
};
