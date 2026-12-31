/** OpenAlex: the open index of research. Asked only when a key is saved. */
import type { SourceAdapter } from './adapter';
import { fetchJson, unreadable } from './http';
import { savedKey } from './saved-key.server';
import { clamp, day, isoDate, plain, tidy, webUrl } from './text';

interface Work {
  title?: string;
  doi?: string | null;
  publication_date?: string;
  primary_location?: { landing_page_url?: string | null; license?: string | null; source?: { display_name?: string } | null } | null;
  authorships?: Array<{ author?: { display_name?: string } }>;
  abstract_inverted_index?: Record<string, number[]> | null;
}

/** OpenAlex sends an abstract as word -> positions. */
export function abstractOf(index: Record<string, number[]> | null | undefined): string | undefined {
  const words: string[] = [];
  for (const [word, at] of Object.entries(index ?? {})) for (const i of at) if (i >= 0 && i < 2_000) words[i] = word;
  return plain(words.join(' '));
}

export function parseOpenAlex(body: { results?: Work[] }, o: { limit: number; since?: Date }) {
  if (!Array.isArray(body?.results)) throw unreadable('OpenAlex');
  return tidy(
    body.results.map((w) => ({
      url: webUrl(w.doi) ?? webUrl(w.primary_location?.landing_page_url) ?? '',
      title: plain(w.title, 300) ?? '',
      publisher: plain(w.primary_location?.source?.display_name, 160) ?? 'OpenAlex',
      author: plain((w.authorships ?? []).slice(0, 5).map((a) => a.author?.display_name).filter(Boolean).join(', '), 300),
      publishedAt: isoDate(w.publication_date),
      kind: 'paper' as const,
      summary: abstractOf(w.abstract_inverted_index),
      licence: plain(w.primary_location?.license, 40),
    })),
    o,
  );
}

export const openalex: SourceAdapter = {
  id: 'openalex',
  label: 'Research index (OpenAlex)',
  paid: false,
  minGapMs: 500,
  available: async () => !!(await savedKey('openalex')),
  async search(q, o) {
    const key = await savedKey('openalex');
    if (!key) throw new Error('OpenAlex was not asked because no key is saved for it.');
    const p = new URLSearchParams({ search: q, 'per-page': String(clamp(o.limit)) });
    if (o.since) p.set('filter', `from_publication_date:${day(o.since)}`);
    return parseOpenAlex(await fetchJson(`https://api.openalex.org/works?${p}`, { label: 'OpenAlex', minGapMs: this.minGapMs, signal: o.signal, onlyHost: 'api.openalex.org', headers: { authorization: `Bearer ${key}` } }), o);
  },
};
