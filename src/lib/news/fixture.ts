// A story to test with. Invented.
import type { NewsStory } from './types';

export const NOW = Date.parse('2026-12-28T12:00:00Z');
export const story = (id: string, over: Partial<NewsStory> = {}): NewsStory => ({
  key: `${over.source ?? 'hacker-news'}:${id}`, source: 'hacker-news', sourceLabel: 'Hacker News', id, title: `Story ${id}`, url: `https://example.test/${id}`,
  canonicalUrl: `example.test/${id}`, discussionUrl: `https://news.ycombinator.com/item?id=${id}`, domain: 'example.test', author: null,
  publishedAt: '2026-12-28T10:00:00Z', score: 0, commentCount: 0, tags: [], summary: '', rank: 0, heat: 0, alsoOn: [], ...over,
});
