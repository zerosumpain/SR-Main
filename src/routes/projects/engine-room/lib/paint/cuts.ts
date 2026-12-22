// cuts.ts — how each poster of the overview turns into the next. They are Cuts as the front
// page's are ($lib/now/cuts/cut): plain functions of how far the page has been scrolled. Each
// belongs to the thing on the poster that it grows out of. One is a fade, at the only place
// where the story stops and something else is said about it.
import type { Cuts } from '$lib/now/cuts/choose';
import { box, circle, curve, lerp, middle, polys, reach, smooth, span, swell, type Cut, type Pt } from '$lib/now/cuts/cut';

/** The hole in the first gear opens as a gear, and turns as it comes. */
export const gear: Cut = {
  top: 'next',
  length: 1.1,
  look: (p, { from, view }) => {
    const { x, y } = middle(from);
    const foot = swell(from.w / 2, reach(x, y, view) + 4, p);
    const tooth = foot * 0.21 * smooth(span(p, 0, 0.14));
    const [n, turn] = [12, smooth(p) * 0.28];
    const at = (i: number, r: number): Pt => [x + Math.cos((i / n + turn) * Math.PI * 2) * r, y + Math.sin((i / n + turn) * Math.PI * 2) * r];
    // Three points along each foot, or the gaps would be flat and the hole not round to begin with.
    return { clip: polys([Array.from({ length: n }, (_, i) => [at(i - 0.29, foot), at(i - 0.17, foot + tooth), at(i, foot + tooth), at(i + 0.17, foot + tooth), at(i + 0.29, foot), at(i + 0.4, foot), at(i + 0.5, foot), at(i + 0.6, foot)]).flat()]) };
  },
};

/** The glint widens into an eye, and the eye opens. */
export const eyelid: Cut = {
  top: 'next',
  length: 1.1,
  look: (p, { from, view }) => {
    const { x, y } = middle(from);
    const far = reach(x, y, view);
    const r = from.w / 2;
    const w = lerp(r, far * 3, smooth(span(p, 0, 0.9)) ** 1.25);
    const h = lerp(r, far * 1.75, smooth(span(p, 0.1, 1)) ** 1.5);
    // From a circle to the shape of an eye: a power of 2 is one, and the other comes to a point.
    const q = smooth(span(p, 0, 0.3));
    const edge = (up: 1 | -1): Pt[] => Array.from({ length: 33 }, (_, i) => {
      const u = Math.cos((1 - i / 32) * Math.PI);
      return [x + u * w, y + up * h * (1 - Math.abs(u) ** lerp(2, 1.7, q)) ** lerp(0.5, 1, q)] as const;
    });
    return { clip: polys([[...edge(-1), ...edge(1).reverse()]]) };
  },
};

/** When the stamp is on the paper. The painting brings it down by the same sum (lib/paint/piles). */
export const DOWN = [0.03, 0.17] as const;
export const falling = (p: number): number => span(p, ...DOWN) ** 2;
/** The stamp comes down, and what it prints is the next poster. */
export const print: Cut = {
  top: 'next',
  length: 1.15,
  look: (p, { from, view }) => {
    const knob = middle(from);
    const pad = from.spots?.[0];
    if (!pad) return { clip: circle(knob.x, knob.y, swell(from.w / 2, reach(knob.x, knob.y, view) + 2, p)) };
    const c = middle(pad);
    const [, rest = pad] = from.spots ?? [];
    const disc = curve(knob.x, lerp(knob.y, middle(rest).y, falling(p)), from.w / 2, from.w / 2);
    const q = span(p, DOWN[1], 1);
    if (q <= 0) return { clip: polys([disc]) };
    // A diamond covers the corner of the view when its two slopes do.
    const far = Math.max(c.x, view.w - c.x) + Math.max(c.y, view.h - c.y) / (pad.h / pad.w) + 4;
    const w = lerp(pad.w / 2, far, q ** 1.7);
    const h = w * (pad.h / pad.w);
    return { clip: polys([disc, [[c.x - w, c.y], [c.x, c.y - h], [c.x + w, c.y], [c.x, c.y + h]]]) };
  },
};

/** Through a lit door, or into a sheet of paper: the thing itself comes up to the reader. */
export const walkInto = (wait = 0): Cut => ({
  top: 'next',
  look: (p, { from: d, view }) => {
    const q = smooth(span(p, wait, 1)) ** 1.35;
    return { clip: box(lerp(d.x, 0, q), lerp(d.y, 0, q), lerp(d.x + d.w, view.w, q), lerp(d.y + d.h, view.h, q)) };
  },
});

/** The ball comes off its hook and swings, nearer each time. */
export const swing: Cut = {
  top: 'next',
  length: 1.15,
  look: (p, { from, view }) => {
    const home = middle(from);
    const loose = p * (1 - p) * 4;
    const x = home.x + Math.sin(p * Math.PI * 2.5) * view.w * 0.16 * loose;
    const y = home.y + (1 - Math.cos(p * Math.PI * 5)) * view.h * 0.05 * loose + smooth(span(p, 0.1, 0.6)) * view.h * 0.12;
    const q = span(p, 0.06, 1) ** 1.55;
    return { clip: circle(x, y, lerp(from.w / 2, reach(x, y, view) + 2, q)) };
  },
};

/**
 * A fade, for two posters on different grounds: the next one's colour comes up over this one
 * until there is nothing else, and then goes, and the next one is there. It is done on the
 * sheet, because a poster that is half transparent shows the page through it.
 */
export const fade: Cut = {
  top: 'next',
  words: { out: [0, 0.4], in: [0.6, 1] },
  look: (p, { view }) => ({
    clip: p < 0.5 ? 'nothing' : 'all',
    over: (x, { to }) => {
      const a = p < 0.5 ? smooth(span(p, 0.04, 0.48)) : 1 - smooth(span(p, 0.52, 0.96));
      if (a <= 0) return;
      x.save();
      x.globalAlpha = a;
      x.fillStyle = to.ground;
      x.fillRect(0, 0, view.w, view.h);
      x.restore();
    },
  }),
};

/** By the poster being left. The overview gives this list to its wall. */
export const OURS: Cuts = {
  'er-top': gear,
  'er-notice': eyelid,
  'er-decide': print,
  'er-queue': walkInto(0.12),
  'er-build': swing,
  'er-pocket': fade,
  'er-typed': walkInto(),
};
