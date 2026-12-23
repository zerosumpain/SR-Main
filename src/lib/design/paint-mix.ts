/**
 * What a design's posters come out as, in hex: for the studio's pictures of
 * them and for its check that their words can be read. The page itself mixes
 * them in CSS (sr-grounds.css, ./css); this does the same sums. Studio only.
 */
import { GROUNDS, PAINTS, ROLES, type Ground as PosterGround } from '$lib/now/palette';
import type { ThemeLayer } from './model';
import { COOL_HUES, PAINT_FAMILIES, RECIPES, type MixedPaint, type PaintFamily, type Recipe } from './paints';
import { fromOklab, mixOklab, toOklab } from './studio-permanent';
import { STOCK_PALETTE, type Ground } from './themes';

export type Paints = Record<(typeof PAINTS)[number], string>;
export type GroundRoles = Record<(typeof ROLES)[number], string>;
export type Posters = { paints: Paints; grounds: Record<PosterGround, GroundRoles> };

/** sr-tokens.css, for the tokens the posters are mixed from. The two inks are the same day and night until a palette moves them. */
const STOCK = {
  ink: '#1a1008',
  cream: '#ede4d4',
  warm: { day: '#e8863a', night: '#e8863a' },
  cool: { day: '#0e5b66', night: '#3fa3b0' },
  green: { day: '#55663a', night: '#8a9a5b' },
} as const;

const RAD = Math.PI / 180;
/** The hue of a colour in OKLCH degrees, and how much of one it has. */
export function hueOf(hex: string): { hue: number; chroma: number } {
  const [, a, b] = toOklab(hex);
  return { hue: (Math.atan2(b, a) / RAD + 360) % 360, chroma: Math.hypot(a, b) };
}
/** Below this a colour is a grey: it has no hue to paint with. */
export const GREY = 0.02;

/** One paint, mixed from the hue of a colour. */
export function mixPaint(name: MixedPaint, from: string, strength = 1): string {
  const r: Recipe = RECIPES[name];
  let { hue } = hueOf(from);
  if (r.family === 'cool') hue = Math.min(COOL_HUES[1], Math.max(COOL_HUES[0], hue));
  hue += r.turn ?? 0;
  const c = Math.round(r.c * strength * 1000) / 1000;
  return fromOklab([r.l, c * Math.cos(hue * RAD), c * Math.sin(hue * RAD)]);
}
/** `color-mix(in srgb, a pct%, b)`. */
export function mixSrgb(a: string, b: string, pct: number): string {
  const at = (h: string, i: number) => parseInt(h.slice(1 + i * 2, 3 + i * 2), 16);
  return `#${[0, 1, 2].map((i) => Math.round((at(a, i) * pct + at(b, i) * (100 - pct)) / 100).toString(16).padStart(2, '0')).join('')}`;
}

/** The colour a family takes its hue from: its own, else the one it follows. */
export function familySource(l: ThemeLayer, family: PaintFamily, theme: Ground): string {
  const follows = {
    warm: l.accent.night,
    cool: l.second[theme],
    green: l.status.good?.[theme],
  }[family];
  return l.paints[family] ?? follows ?? STOCK[family][theme];
}
/** The colour a family is known by: orange, petrol, olive. */
export const leadPaint = (l: ThemeLayer, family: PaintFamily, theme: Ground): string => mixPaint(PAINT_FAMILIES[family].lead, familySource(l, family, theme), l.paints.strength);

/** Every paint and every ground of a design, by day or by night. */
export function postersOf(l: ThemeLayer, theme: Ground): Posters {
  // A palette set for light pages reaches the dark ones too, until they have their own (./css).
  const ink = l.palette[theme]?.chrome ?? l.palette.day?.chrome ?? STOCK.ink;
  const cream = l.palette[theme]?.chromeInk ?? l.palette.day?.chromeInk ?? STOCK.cream;
  const mixed = Object.fromEntries((Object.entries(RECIPES) as [MixedPaint, Recipe][]).map(([name, r]) => [name, mixPaint(name, familySource(l, r.family, theme), l.paints.strength)])) as Record<MixedPaint, string>;
  const c: Paints = { ink, cream, paper: mixSrgb(cream, '#ffffff', 62), ...mixed };
  const page = l.palette[theme]?.ground ?? STOCK_PALETTE[theme].ground;
  const words = l.palette[theme]?.ink ?? STOCK_PALETTE[theme].ink;
  const day = theme === 'day';
  const sky = mixSrgb(c.deep, c.ink, 55);
  return {
    paints: c,
    // The same table as sr-grounds.css, ground by ground.
    grounds: {
      ink: { ground: page, text: words, soft: mixOklab(words, page, 80), mark: l.accent[theme] ?? (day ? '#c4570a' : '#e07b2a'), mark2: l.second[theme] ?? STOCK.cool[theme], line: mixSrgb(words, page, 24) },
      cream: { ground: words, text: page, soft: mixSrgb(page, words, 80), mark: day ? c.orange : c.burnt, mark2: day ? c.pale : c.petrol, line: mixSrgb(page, words, 24) },
      orange: { ground: c.orange, text: c.ink, soft: mixSrgb(c.ink, c.orange, 88), mark: c.paper, mark2: c.deep, line: mixSrgb(c.ink, c.orange, 26) },
      petrol: { ground: c.petrol, text: c.cream, soft: mixSrgb(c.cream, c.petrol, 86), mark: c.orange, mark2: c.pale, line: mixSrgb(c.pale, c.petrol, 34) },
      pale: { ground: c.pale, text: c.ink, soft: mixSrgb(c.ink, c.pale, 86), mark: c.paper, mark2: c.deep, line: mixSrgb(c.ink, c.pale, 26) },
      olive: { ground: c.olive, text: c.paper, soft: mixSrgb(c.paper, c.olive, 88), mark: c.orange, mark2: mixSrgb(c.leaf, c.cream, 50), line: mixSrgb(c.cream, c.olive, 26) },
      sky: { ground: sky, text: c.cream, soft: mixSrgb(c.cream, c.deep, 86), mark: c.orange, mark2: c.pale, line: mixSrgb(c.pale, c.ink, 26) },
    },
  };
}

/** The plain dark band a page opens in when it has no colour: the top bar's own two, which is what choosing ink gives an opener. */
export function plainBand(l: ThemeLayer, theme: Ground): GroundRoles {
  const pal = { ...STOCK_PALETTE[theme], ...l.palette[theme] };
  const accent = l.accent.night ?? STOCK.warm.night;
  const quiet = mixSrgb(pal.chromeInk, pal.chrome, 80);
  return { ground: pal.chrome, text: pal.chromeInk, soft: quiet, mark: accent, mark2: quiet, line: mixSrgb(pal.chromeInk, pal.chrome, 16) };
}

/** What each ground is called, in the order they are shown. */
export const GROUND_LIST: readonly { id: PosterGround; name: string; /** Its paint, and what it is called once that is another hue. */ of?: [PaintFamily, string] }[] = [
  { id: 'orange', name: 'Orange', of: ['warm', 'Warm'] },
  { id: 'petrol', name: 'Petrol', of: ['cool', 'Cool'] },
  { id: 'pale', name: 'Pale', of: ['cool', 'Cool, pale'] },
  { id: 'olive', name: 'Olive', of: ['green', 'Green'] },
  { id: 'sky', name: 'Night sky' },
  { id: 'cream', name: 'Turned page' },
  { id: 'ink', name: 'Ink' },
];
export const groundName = (g: string): string => GROUND_LIST.find((x) => x.id === g)?.name ?? g;
/** The same, true to the design: petrol painted indigo is not called petrol. */
export function groundNameIn(l: ThemeLayer, g: string): string {
  const of = GROUND_LIST.find((x) => x.id === g)?.of;
  if (!of) return groundName(g);
  const [now, was] = [l, null].map((x) => hueOf(x ? leadPaint(x, of[0], 'day') : mixPaint(PAINT_FAMILIES[of[0]].lead, STOCK[of[0]].day)).hue);
  const d = Math.abs(now - was);
  return Math.min(d, 360 - d) < 20 ? groundName(g) : of[1];
}
if (GROUND_LIST.length !== GROUNDS.length) throw new Error('A ground has no name in the studio.');
