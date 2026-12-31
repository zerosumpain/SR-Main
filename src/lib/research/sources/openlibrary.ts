/** Open Library: books. */
import type { SourceAdapter } from './adapter';
import { fetchJson, unreadable } from './http';
import { clamp, plain, tidy } from './text';

interface Doc { key?: string; title?: string; author_name?: string[]; first_publish_year?: number; first_sentence?: string[] }

export function parseOpenLibrary(body: { docs?: Doc[] }, o: { limit: number; since?: Date }) {
  if (!Array.isArray(body?.docs)) throw unreadable('Open Library');
  const from = o.since?.getUTCFullYear();
  return tidy(
    body.docs.map((d) =>
      d.key?.startsWith('/works/') && !(from && d.first_publish_year && d.first_publish_year < from)
        ? {
            url: `https://openlibrary.org${d.key}`,
            title: plain(d.title, 300) ?? '',
            publisher: 'Open Library',
            author: plain(d.author_name?.slice(0, 5).join(', '), 300),
            summary: plain([d.first_publish_year ? `First published ${d.first_publish_year}.` : '', d.first_sentence?.[0] ?? ''].filter(Boolean).join(' '), 500),
          }
        : null,
    ),
    { limit: o.limit },
  );
}

export const openlibrary: SourceAdapter = {
  id: 'openlibrary',
  label: 'Books (Open Library)',
  paid: false,
  minGapMs: 1_000,
  async search(q, o) {
    const p = new URLSearchParams({ q, limit: String(clamp(o.limit)), fields: 'key,title,author_name,first_publish_year,first_sentence' });
    return parseOpenLibrary(await fetchJson(`https://openlibrary.org/search.json?${p}`, { label: 'Open Library', minGapMs: this.minGapMs, signal: o.signal }), o);
  },
};
