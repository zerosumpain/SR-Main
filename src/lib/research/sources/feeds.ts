/**
 * The news desk's feeds, read for what mentions the question. The registry is
 * only read; nothing here changes what the desk shows.
 */
import { NEWS_SOURCE_DEFS, type NewsSourceDef } from '$lib/constants/news-sources';
import type { Candidate } from '../types';
import type { SourceAdapter } from './adapter';
import { fetchText } from './http';
import { isoDate, plain, tidy, webUrl } from './text';
import { readEntries } from './xml';

/** A feed's stories, without the publisher's own words: their terms vary and we do not need them. */
export interface FeedStory extends Candidate {
  haystack: string;
}

export async function parseFeedStories(xml: string, label: string): Promise<FeedStory[]> {
  return readEntries(xml, label, (e) => {
    const title = plain(e.text('title'), 300) ?? '';
    const words = plain(e.text('description') || e.text('summary') || e.text('content')) ?? '';
    return {
      url: webUrl(e.link) ?? '',
      title,
      publisher: label,
      publishedAt: isoDate(e.text('pubDate') || e.text('published') || e.text('updated')),
      haystack: `${title} ${words}`.toLowerCase(),
    };
  });
}

/** Stories naming at least half of the question's words (and at least one), best first. */
export function matchStories(stories: FeedStory[], q: string, o: { limit: number; since?: Date }): Candidate[] {
  const words = [...new Set(q.toLowerCase().split(/[^\p{L}\p{N}]+/u).filter((w) => w.length > 2 && !/^(the|and|for|with|what|how|why|are|does)$/.test(w)))];
  if (!words.length) return [];
  const need = Math.max(1, Math.ceil(words.length / 2));
  const ranked = stories
    .map((s) => ({ s, hits: words.filter((w) => new RegExp(`(?<![\\p{L}\\p{N}])${w}`, 'u').test(s.haystack)).length }))
    .filter((m) => m.hits >= need)
    .sort((a, b) => b.hits - a.hits || (b.s.publishedAt ?? '').localeCompare(a.s.publishedAt ?? ''));
  return tidy(ranked.map(({ s: { haystack: _, ...c } }) => c), o);
}

/** Fourteen feeds a question, asked several questions a minute: each is fetched once in ten. */
const KEEP_MS = 10 * 60_000;
const kept = new Map<string, { at: number; stories: FeedStory[] }>();

/** Test seam. */
export function resetFeedMemory(): void {
  kept.clear();
}

export const feeds: SourceAdapter = {
  id: 'feeds',
  label: 'News feeds',
  paid: false,
  minGapMs: 1_000,
  async search(q, o) {
    const defs = (NEWS_SOURCE_DEFS as readonly NewsSourceDef[]).filter((d) => d.feedUrl);
    const read = await Promise.allSettled(
      defs.map(async (d) => {
        const hit = kept.get(d.id);
        if (hit && Date.now() - hit.at < KEEP_MS) return hit.stories;
        const xml = await fetchText(d.feedUrl!, {
          label: d.label,
          minGapMs: this.minGapMs,
          signal: o.signal,
          ...(d.userAgent ? { headers: { 'user-agent': d.userAgent } } : {}),
        });
        const stories = await parseFeedStories(xml, d.label);
        kept.set(d.id, { at: Date.now(), stories });
        return stories;
      }),
    );
    o.signal?.throwIfAborted();
    const ok = read.flatMap((r) => (r.status === 'fulfilled' ? [r.value] : []));
    if (!ok.length) throw new Error('None of the news feeds could be read.');
    return matchStories(ok.flat(), q, o);
  },
};
