/**
 * How well a finding stands, worked out from who says it. PURE.
 *
 * Code decides this, never a model. Two pages from one publisher are one voice,
 * and so are two publishers printing the same words, or nearly: a press notice
 * copied ten times, with a word changed here and there, is still one source.
 */
import type { Standing } from './types';

export interface Voice {
  sourceId: string;
  publisher: string | null;
  stance: 'supports' | 'contradicts';
  quote: string;
}

/** Shorter than this, two people can write the same words by chance. */
const COPIED_CHARS = 60;
/** Fewer words than this must match exactly: two people can put a short plain fact almost alike. */
const TWEAKED_WORDS = 15;
/** One word in this many may be changed, added or left out of a longer passage. */
const WORDS_PER_CHANGE = 10;

/** "The BBC", "bbc" and "www.bbc" are one publisher. */
export const publisherKey = (name: string | null | undefined): string =>
  (name ?? '')
    .toLowerCase()
    .replace(/^www\./, '')
    .replace(/^the\s+/, '')
    .replace(/[^\p{L}\p{N}.]+/gu, ' ')
    .trim();

const words = (quote: string) => quote.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();

/**
 * Is the shorter passage inside the longer, give or take a changed word? A
 * release is often quoted in part. A changed figure is no slip of the pen: two
 * trials written up to one pattern are two trials.
 */
function copied(a: string, b: string): boolean {
  const [short, long] = a.length <= b.length ? [a, b] : [b, a];
  if (short.length < COPIED_CHARS) return false;
  if (` ${long} `.includes(` ${short} `)) return true;
  const [x, y] = [short.split(' '), long.split(' ')];
  if (x.length < TWEAKED_WORDS) return false;
  // Fewest changes that turn the shorter into some stretch of the longer, wherever it starts and ends.
  let row = new Array<number>(y.length + 1).fill(0);
  for (const word of x) {
    const cost = /\d/.test(word) ? x.length : 1;
    const next = [row[0] + cost];
    for (let j = 1; j <= y.length; j += 1) next[j] = Math.min(row[j - 1] + (word === y[j - 1] ? 0 : cost), row[j] + cost, next[j - 1] + 1);
    row = next;
  }
  return Math.min(...row) <= Math.floor(x.length / WORDS_PER_CHANGE);
}

/** Publishers that do not merely repeat one another. Unnamed publishers count as one between them. */
export function independentVoices(voices: Voice[]): number {
  const parent = new Map<string, string>();
  const root = (k: string): string => {
    const up = parent.get(k);
    return up === undefined || up === k ? k : root(up);
  };
  const heard: Array<{ key: string; said: string }> = [];
  for (const v of voices) {
    const key = publisherKey(v.publisher);
    if (!parent.has(key)) parent.set(key, key);
    const said = words(v.quote);
    for (const h of heard) if (root(h.key) !== root(key) && copied(h.said, said)) parent.set(root(key), root(h.key));
    heard.push({ key, said });
  }
  return [...parent.keys()].filter((k) => root(k) === k).length;
}

export function weigh(voices: Voice[]): { standing: Standing; supporting: number; against: number } {
  const supporting = independentVoices(voices.filter((v) => v.stance === 'supports'));
  const against = independentVoices(voices.filter((v) => v.stance === 'contradicts'));
  const standing: Standing =
    against === 0
      ? supporting >= 2 ? 'agreed' : 'single'
      : supporting === 0 || (against >= 2 && against > supporting) ? 'contradicted' : 'disputed';
  return { standing, supporting, against };
}
