/** Hacker News stories, through the Algolia search. */
import type { SourceAdapter } from './adapter';
import { fetchJson, unreadable } from './http';
import { clamp, isoDate, plain, tidy, webUrl } from './text';

interface Hit { objectID?: string; title?: string; url?: string | null; author?: string; created_at?: string; points?: number; num_comments?: number }

export function parseHackerNews(body: { hits?: Hit[] }, o: { limit: number; since?: Date }) {
  if (!Array.isArray(body?.hits)) throw unreadable('Hacker News');
  return tidy(
    body.hits.map((h) => ({
      url: webUrl(h.url) ?? (h.objectID ? `https://news.ycombinator.com/item?id=${encodeURIComponent(h.objectID)}` : ''),
      title: plain(h.title, 300) ?? '',
      author: plain(h.author, 80),
      publishedAt: isoDate(h.created_at),
      summary: typeof h.points === 'number' ? `On Hacker News: ${h.points} points, ${h.num_comments ?? 0} comments.` : undefined,
    })),
    o,
  );
}

export const hackernews: SourceAdapter = {
  id: 'hackernews',
  label: 'Hacker News',
  paid: false,
  minGapMs: 500,
  async search(q, o) {
    const p = new URLSearchParams({ query: q, tags: 'story', hitsPerPage: String(clamp(o.limit)) });
    if (o.since) p.set('numericFilters', `created_at_i>${Math.floor(o.since.getTime() / 1_000)}`);
    return parseHackerNews(await fetchJson(`https://hn.algolia.com/api/v1/search?${p}`, { label: 'Hacker News', minGapMs: this.minGapMs, signal: o.signal }), o);
  },
};
