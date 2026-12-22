/**
 * The small sums every /now drawing leans on. No drawing here may hang the
 * page: every helper gives an answer for a count of null-ish, 0, 1 and
 * millions, and no loop below runs until a figure tells it to stop.
 */
export const clamp = (v: number, lo = 0, hi = 1): number => Math.min(hi, Math.max(lo, v));
export const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;
/** Fast, then settling. */
export const easeOut = (t: number): number => 1 - (1 - clamp(t)) ** 3;
/** Goes a little past and comes back: for something landing or popping in. */
export const overshoot = (t: number): number => {
  const u = clamp(t) - 1;
  return Math.max(0, 1 + 2.2 * u * u * u + 1.2 * u * u);
};
/** A bump of height 1 around 0, `width` wide. */
export const bump = (d: number, width: number): number => Math.exp(-((d / width) ** 2));

/** 0..1, always the same for the same `i`: a drawing must not reshuffle when a figure changes. */
export function noise(i: number, k = 1): number {
  const x = Math.sin(i * 127.1 + k * 311.7) * 43758.5453;
  return x - Math.floor(x);
}

/** A count as a drawing may use it: whole, not negative, never NaN. */
export const whole = (n: number | null | undefined): number => (Number.isFinite(n) ? Math.max(0, Math.floor(n as number)) : 0);

export interface Tally {
  /** How many things one mark stands for: 1, 2, 5, 10, 20, 50... */
  per: number;
  /** How many marks to draw, never more than the cap. */
  marks: number;
}
/** One mark each while that fits, then the next round unit up. Say the unit in the key (`eachWords`). */
export function tally(n: number | null | undefined, cap: number): Tally {
  const count = whole(n);
  const most = Math.max(1, whole(cap));
  if (count <= most) return { per: 1, marks: count };
  const need = count / most;
  const ten = 10 ** Math.floor(Math.log10(need));
  const per = [1, 2, 5, 10].map((m) => m * ten).find((p) => p >= need && Number.isInteger(p)) ?? ten * 10;
  return { per, marks: Math.ceil(count / per) };
}

/** "One figure, one visitor", or "One figure, 5 visitors" once the unit has changed. */
export const eachWords = (mark: string, per: number, one: string, many: string): string =>
  per === 1 ? `One ${mark}, one ${one}` : `One ${mark}, ${full(per)} ${many}`;

/** `k` different places among `n`, spread out evenly with a little wobble. Never more than `n`. */
export function spread(n: number, k: number, salt = 1): number[] {
  const count = whole(n);
  const want = Math.min(count, whole(k));
  return Array.from({ length: want }, (_, i) => {
    const from = Math.floor((i * count) / want);
    const to = Math.floor(((i + 1) * count) / want);
    return from + Math.floor(noise(i, salt) * (to - from));
  });
}

/** Whole digits while they can be read at a glance, "1.9m" after that. */
export function full(n: number | null | undefined): string {
  if (n === null || n === undefined || !Number.isFinite(n)) return '—';
  if (n < 1_000_000) return Math.round(n).toLocaleString('en-GB');
  return `${(n / 1_000_000).toFixed(n < 99_950_000 ? 1 : 0).replace(/\.0$/, '')}m`;
}
export const plural = (n: number | null | undefined, one: string, many = `${one}s`): string => (n === 1 ? one : many);

/** Inter at 800, in ems, measured once in a browser. Anything else is taken as a wide letter. */
const EM: Record<string, number> = { 0: 0.665, 1: 0.4, 2: 0.615, 3: 0.63, 4: 0.675, 5: 0.61, 6: 0.63, 7: 0.565, 8: 0.625, 9: 0.63, ',': 0.255, '.': 0.255, k: 0.57, m: 0.9, '%': 0.95, '°': 0.44, ' ': 0.25, '—': 1 };
export const TRACKING = -0.045;
/** How wide a figure is, in ems, so its size can be worked out before a browser has seen it. */
export function emWidth(text: string): number {
  const wide = [...text].reduce((sum, ch) => sum + (EM[ch] ?? 0.72) + TRACKING, 0);
  return Math.max(0.5, Math.round(wide * 1000) / 1000);
}

export interface Reel {
  ch: string;
  /** The digit it rolls from; null for a comma, a letter or a point, which stay put. */
  from: number | null;
}
/** Digit by digit from the old figure to the new one, lined up from the right. No old figure rolls from nought. */
export function reels(from: string | null, to: string): Reel[] {
  const old = [...(from ?? '')].filter((c) => /\d/.test(c)).reverse();
  let k = 0;
  return [...to]
    .reverse()
    .map((ch) => (/\d/.test(ch) ? { ch, from: Number(old[k++] ?? 0) } : { ch, from: null }))
    .reverse();
}
