/** English Wikipedia: search, with each page's opening section. */
import type { SourceAdapter } from './adapter';
import { fetchJson, unreadable } from './http';
import { clamp, plain, tidy, webUrl } from './text';

interface Page { index?: number; title?: string; fullurl?: string; extract?: string }
/** A search with no matches answers with no `query` at all. A refusal carries `error`, on a 200. */
export interface MediaWikiBody<T> { error?: { code?: string }; batchcomplete?: unknown; query?: { pages?: T[] } }

/** The pages in search order, which the API does not keep. */
export function mediaWikiPages<T extends { index?: number }>(body: MediaWikiBody<T>, label: string): T[] {
  if (body?.error) throw new Error(`${label} is too busy or refused the search. Try again later.`);
  if (!body?.query && body?.batchcomplete === undefined) throw unreadable(label);
  return [...(body.query?.pages ?? [])].sort((a, b) => (a.index ?? 0) - (b.index ?? 0));
}

export function parseWikipedia(body: MediaWikiBody<Page>, o: { limit: number }) {
  return tidy(
    mediaWikiPages(body, 'Wikipedia').map((p) => ({
      url: webUrl(p.fullurl) ?? '',
      title: plain(p.title, 300) ?? '',
      publisher: 'Wikipedia',
      summary: plain(p.extract),
      licence: 'CC BY-SA 4.0',
    })),
    { limit: o.limit },
  );
}

export const wikipedia: SourceAdapter = {
  id: 'wikipedia',
  label: 'Wikipedia',
  paid: false,
  minGapMs: 500,
  async search(q, o) {
    const p = new URLSearchParams({
      action: 'query', format: 'json', formatversion: '2', generator: 'search', gsrsearch: q, gsrlimit: String(clamp(o.limit)),
      prop: 'extracts|info', inprop: 'url', exintro: '1', explaintext: '1', exlimit: 'max',
    });
    return parseWikipedia(await fetchJson(`https://en.wikipedia.org/w/api.php?${p}`, { label: 'Wikipedia', minGapMs: this.minGapMs, signal: o.signal }), o);
  },
};
