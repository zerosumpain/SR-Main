// src/lib/daydream/usage.ts
//
// How much of the ChatGPT allowance daydream has used. PURE.
//
// ChatGPT reports one figure for the whole account, in whole percents. A look
// uses a few hundredths of one, so the difference before and after it was
// nought every time, and added up to nought (2026-12-27). What each call spent IS
// known, in tokens, for everything the site and its apps ask. So daydream's part
// is its part of those tokens, of the percentage ChatGPT gives.
//
// What it leaves out is anything on the same account that does not report to
// the site, such as Codex used by hand. That makes daydream's part look bigger
// than it is, never smaller, which is the safe way to be wrong.

export interface Tokens {
  input: number;
  /** Of the input, what was served from the cache. */
  cached: number;
  output: number;
}

/** What a call weighs. Reading from the cache costs about a tenth, and writing about six times: the usual ratio of prices, as ChatGPT gives none for the allowance. */
export const weigh = (t: Tokens): number => Math.max(0, t.input - t.cached) + t.cached * 0.1 + t.output * 6;

/** Percentage points of a window that are daydream's. */
export const partOf = (usedPercent: number, ours: number, all: number): number => (all > 0 ? usedPercent * Math.min(1, Math.max(0, ours / all)) : 0);

/** "0.4%", "12%", and never a bare nought for something that was used. */
export function pctWords(n: number): string {
  if (n <= 0) return '0%';
  if (n < 0.1) return 'under 0.1%';
  return `${n < 10 ? Math.round(n * 10) / 10 : Math.round(n)}%`;
}
