/**
 * How the poster paints are mixed ($lib/styles/sr-grounds.css), for the design
 * studio to mix them again from another colour. Client-safe and in every
 * page's bundle: ./css writes these; the pictures and sums are in ./paint-mix.
 *
 * A paint takes only its HUE from a colour. How light and how strong it is are
 * the recipe's, because the words on a poster are set in one of two colours
 * and have to be readable on every ground whatever hue is picked. That is why
 * the studio offers a colour per family and never a free colour per paint.
 * paints.test.ts holds this list to the sheet.
 */
import type { PAINTS } from '$lib/now/palette';

type Paint = (typeof PAINTS)[number];

/** The three families a poster is painted from. `from` is the token each takes its hue from until it is given its own. */
export const PAINT_FAMILIES = {
  warm: { from: '--accent-on-dark', lead: 'orange' },
  cool: { from: '--accent-ink', lead: 'petrol' },
  green: { from: '--good', lead: 'olive' },
} as const satisfies Record<string, { from: `--${string}`; lead: Paint }>;
export type PaintFamily = keyof typeof PAINT_FAMILIES;
export const PAINT_FAMILY_IDS = Object.keys(PAINT_FAMILIES) as PaintFamily[];

export interface Recipe {
  family: PaintFamily;
  /** OKLCH lightness and chroma. */
  l: number;
  c: number;
  /** Degrees added to the hue. */
  turn?: number;
}
export const RECIPES = {
  orange: { family: 'warm', l: 0.715, c: 0.15 },
  burnt: { family: 'warm', l: 0.565, c: 0.16, turn: -9 },
  rust: { family: 'warm', l: 0.34, c: 0.085 },
  petrol: { family: 'cool', l: 0.434, c: 0.073 },
  deep: { family: 'cool', l: 0.345, c: 0.058 },
  pale: { family: 'cool', l: 0.745, c: 0.062 },
  olive: { family: 'green', l: 0.482, c: 0.065 },
  leaf: { family: 'green', l: 0.665, c: 0.085 },
} as const satisfies Partial<Record<Paint, Recipe>>;
export type MixedPaint = keyof typeof RECIPES;

/** The cool family stays between green and violet: a yellow or a red this dark is mud. */
export const COOL_HUES = [165, 285] as const;

/** The paints of a design: a colour whose hue a family takes, and how strong they all are (1 is the stock). */
export interface PaintSettings {
  warm?: string;
  cool?: string;
  green?: string;
  strength?: number;
}
/** Softer than this is grey; stronger than this and small words on a ground start to buzz. */
export const PAINT_STRENGTH = { min: 0.4, max: 1.2 } as const;

const hueOf = (r: Recipe) => (r.family === 'cool' ? `clamp(${COOL_HUES[0]}, h, ${COOL_HUES[1]})` : r.turn ? `calc(h ${r.turn < 0 ? '-' : '+'} ${Math.abs(r.turn)})` : 'h');

/** The paints these settings change, as declarations: the sheet's own formula with another colour, or another strength, in it. */
export function paintDecls(p: PaintSettings): string[] {
  const k = p.strength ?? 1;
  return (Object.entries(RECIPES) as [MixedPaint, Recipe][])
    .filter(([, r]) => p[r.family] !== undefined || k !== 1)
    .map(([name, r]) => {
      const from = p[r.family] ?? `var(${PAINT_FAMILIES[r.family].from})`;
      return `--c-${name}: color-mix(in srgb, oklch(from ${from} ${r.l} ${Math.round(r.c * k * 1000) / 1000} ${hueOf(r)}) 100%, black)`;
    });
}
