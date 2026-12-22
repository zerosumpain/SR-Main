// gear.ts — the study's own shape. One function draws every cog on these pages, and one
// works out how to set two of them so their teeth meet. Plain sums: no browser needed.

const round = (v: number): string => v.toFixed(1);

export interface Gear {
  /** How many teeth. */
  n: number;
  /** To the foot of a tooth. */
  r: number;
  /** How far a tooth stands out. */
  tooth: number;
}

/** Where the teeth of two gears meet: half way up a tooth. Their middles are this far apart, added together. */
export const pitch = (g: Gear): number => g.r + g.tooth / 2;

/** A cog round 0, 0. `phase` turns it, in whole turns. `hole` cuts its middle out (fill-rule evenodd). */
export function cog({ n, r, tooth }: Gear, phase = 0, hole = 0): string {
  const at = (turn: number, far: number) => `${round(Math.cos((turn + phase) * 2 * Math.PI) * far)} ${round(Math.sin((turn + phase) * 2 * Math.PI) * far)}`;
  const teeth = Array.from({ length: n }, (_, i) =>
    [at((i - 0.29) / n, r), at((i - 0.17) / n, r + tooth), at((i + 0.17) / n, r + tooth), at((i + 0.29) / n, r)].join('L'),
  ).join('L');
  const middle = hole > 0 ? `M${hole} 0A${hole} ${hole} 0 1 0 ${-hole} 0A${hole} ${hole} 0 1 0 ${hole} 0Z` : '';
  return `M${teeth}Z${middle}`;
}

/**
 * The phase the second gear needs for a tooth of one to sit in a gap of the other, when it
 * stands `way` (in turns: 0 is to the right, a quarter is below) from the first.
 */
export function meshed(first: Gear, phase: number, way: number, second: Gear): number {
  const tooth = (way - phase) * first.n;
  return way + 0.5 - (0.5 - tooth) / second.n;
}
