/** arXiv preprints, as Atom. Their terms ask for no more than one request every three seconds. */
import type { SourceAdapter } from './adapter';
import { fetchText } from './http';
import { clamp, day, isoDate, plain, tidy, webUrl } from './text';
import { readEntries } from './xml';

/** Every word required: arXiv reads a bare phrase as "any of these". */
export function arxivQuery(q: string, since?: Date): string {
  const words = q.replace(/[^\p{L}\p{N}\s-]/gu, ' ').split(/\s+/).filter((w) => w.length > 1 && !/^(and|or|not|andnot|the|of|in)$/i.test(w)).slice(0, 8);
  const terms = words.map((w) => `all:${w}`).join(' AND ');
  if (!terms || !since) return terms;
  return `${terms} AND submittedDate:[${day(since).replaceAll('-', '')}0000 TO 999912312359]`;
}

export async function parseArxiv(xml: string, o: { limit: number; since?: Date }) {
  const found = await readEntries(xml, 'arXiv', (e) => ({
    url: (webUrl(e.link) ?? '').replace(/^http:/, 'https:'),
    title: plain(e.text('title'), 300) ?? '',
    publisher: 'arXiv',
    author: plain(e.all('name').slice(0, 5).map((n) => n.textContent?.trim()).filter(Boolean).join(', '), 300),
    publishedAt: isoDate(e.text('published') || e.text('updated')),
    kind: 'paper' as const,
    summary: plain(e.text('summary')),
  }));
  return tidy(found, o);
}

export const arxiv: SourceAdapter = {
  id: 'arxiv',
  label: 'arXiv preprints',
  paid: false,
  minGapMs: 3_000,
  async search(q, o) {
    const query = arxivQuery(q, o.since);
    if (!query) return [];
    const p = new URLSearchParams({ search_query: query, max_results: String(clamp(o.limit)), sortBy: 'relevance' });
    const xml = await fetchText(`https://export.arxiv.org/api/query?${p}`, { label: 'arXiv', minGapMs: this.minGapMs, signal: o.signal, timeoutMs: 25_000 });
    // No date filter on our side: `published` is the first version, the query already filtered.
    return parseArxiv(xml, o);
  },
};
