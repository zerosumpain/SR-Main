/**
 * How well a finding stands, worked out from who says it. PURE.
 *
 * Code decides this, never a model. Two pages from one publisher are one voice,
 * and so are two publishers printing the same words: a press notice copied ten
 * times is still one source.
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

/** "The BBC", "bbc" and "www.bbc" are one publisher. */
export const publisherKey = (name: string | null | undefined): string =>
  (name ?? '')
    .toLowerCase()
    .replace(/^www\./, '')
    .replace(/^the\s+/, '')
    .replace(/[^\p{L}\p{N}.]+/gu, ' ')
    .trim();

const words = (quote: string) => quote.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();

/** Publishers that do not merely repeat one another. Unnamed publishers count as one between them. */
export function independentVoices(voices: Voice[]): number {
  const parent = new Map<string, string>();
  const root = (k: string): string => {
    const up = parent.get(k);
    return up === undefined || up === k ? k : root(up);
  };
  const byQuote = new Map<string, string>();
  for (const v of voices) {
    const key = publisherKey(v.publisher);
    if (!parent.has(key)) parent.set(key, key);
    const said = words(v.quote);
    if (said.length < COPIED_CHARS) continue;
    const first = byQuote.get(said);
    if (first === undefined) byQuote.set(said, key);
    else parent.set(root(key), root(first));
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
