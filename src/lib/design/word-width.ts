// word-width.ts — how wide a word is in the display face, so it can be set to fill its column
// before a browser has seen it: a page's cover, the Engine Room's titles, the projects wall.
// The front page does the same for figures (lib/now/maths).
/** Inter at 800, capitals, in ems, measured once in a browser. */
const EM: Record<string, number> = {
  A: 0.737, B: 0.647, C: 0.728, D: 0.706, E: 0.619, F: 0.593, G: 0.738, H: 0.722, I: 0.27, J: 0.573, K: 0.706, L: 0.565, M: 0.909,
  N: 0.731, O: 0.747, P: 0.639, Q: 0.747, R: 0.658, S: 0.668, T: 0.646, U: 0.705, V: 0.727, W: 1.016, X: 0.718, Y: 0.709, Z: 0.643, ' ': 0.25, '’': 0.32, "'": 0.3, ',': 0.32, '.': 0.32, '!': 0.33, '?': 0.62, '-': 0.48, '–': 0.7, '%': 1.02, '$': 0.66,
};
export const TRACKING = -0.045;

/**
 * A width in ems for a `--em`, allowing for the headline face the design studio
 * has chosen (`--display-fit`, ./css). Unset, the face is Inter and it is the width itself.
 */
export const emVar = (ems: number): string => `calc(${ems} * var(--display-fit, 1))`;

/** The longest of a headline's lines, in ems. An *underlined* word's asterisks aren't set. */
export const longestEms = (lines: readonly string[]): number => Math.max(...lines.map((l) => wordEms(l.replaceAll('*', ''))));

/** The width of a line of capitals, in ems. Anything not measured is taken as a wide letter. */
export const wordEms = (text: string): number =>
  Math.max(0.5, Math.round([...text.toUpperCase()].reduce((sum, ch) => sum + (EM[ch] ?? 0.75) + TRACKING, 0) * 1000) / 1000);
