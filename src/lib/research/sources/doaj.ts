/** The Directory of Open Access Journals. */
import type { SourceAdapter } from './adapter';
import { fetchJson, unreadable } from './http';
import { clamp, isoDate, plain, tidy, webUrl } from './text';

interface Article {
  bibjson?: {
    title?: string;
    abstract?: string;
    year?: string;
    month?: string;
    author?: Array<{ name?: string }>;
    link?: Array<{ type?: string; url?: string }>;
    identifier?: Array<{ type?: string; id?: string }>;
    journal?: { title?: string };
  };
}

export function parseDoaj(body: { results?: Article[] }, o: { limit: number; since?: Date }) {
  if (!Array.isArray(body?.results)) throw unreadable('DOAJ');
  return tidy(
    body.results.map(({ bibjson: b }) => {
      if (!b) return null;
      const doi = b.identifier?.find((i) => i.type === 'doi')?.id;
      const month = Number(b.month);
      return {
        url: webUrl(b.link?.find((l) => l.type === 'fulltext')?.url) ?? (doi ? `https://doi.org/${doi}` : ''),
        title: plain(b.title, 300) ?? '',
        publisher: plain(b.journal?.title, 160) ?? 'DOAJ',
        author: plain((b.author ?? []).slice(0, 5).map((a) => a.name).filter(Boolean).join(', '), 300),
        publishedAt: b.year ? isoDate(Date.UTC(Number(b.year), month >= 1 && month <= 12 ? month - 1 : 0, 1)) : undefined,
        kind: 'paper' as const,
        summary: plain(b.abstract),
      };
    }),
    o,
  );
}

export const doaj: SourceAdapter = {
  id: 'doaj',
  label: 'Open access journals (DOAJ)',
  paid: false,
  minGapMs: 1_000,
  async search(q, o) {
    // The query sits in the path, where a slash or an operator would change what is asked.
    const words = q.replace(/[^\p{L}\p{N}\s-]/gu, ' ').replace(/\s+/g, ' ').trim();
    if (!words) return [];
    const url = `https://doaj.org/api/search/articles/${encodeURIComponent(words)}?pageSize=${clamp(o.limit)}`;
    return parseDoaj(await fetchJson(url, { label: 'DOAJ', minGapMs: this.minGapMs, signal: o.signal }), o);
  },
};
