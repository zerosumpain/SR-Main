/** `[3]` or `[7, 14]`, and not the text of a markdown link. */
const MARKER = /\[(\d{1,3}(?:\s*,\s*\d{1,3})*)\](?!\()/g;

/**
 * A scan or a brief cites its sources by number. The page has the numbered
 * list; whoever is handed only the prose cannot open "[7]" (2026-12-28: jkai
 * was given fifteen numbers and no link). Puts the pages it cites underneath.
 * `sources` in the order they were numbered.
 */
export function withCited(answer: string, sources: Array<{ title: string | null; url: string }>): string {
  const cited = new Set<number>();
  for (const m of answer.matchAll(MARKER)) for (const n of m[1].split(',')) cited.add(Number(n));
  const lines = [...cited]
    .sort((a, b) => a - b)
    .filter((n) => sources[n - 1])
    .map((n) => `[${n}] ${sources[n - 1].title?.trim() || 'Source'}: ${sources[n - 1].url}`);
  return lines.length ? `${answer.trimEnd()}\n\nSources:\n${lines.join('\n')}` : answer;
}
