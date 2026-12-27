// src/lib/daydream/news/article.ts
//
// A news note as its readers see it: what it is called, and the article it was
// written from. PURE, client-safe, and importing nothing: every reader of a
// note reads it, so it must not pull the review in behind it.

export const NEWS_KIND = 'think_news';
export const NEWS_CHANNEL = 'news';
export const NEWS_LABEL = 'In the news';
/** The evidence kind that carries the article: its id is the story's key. */
export const NEWS_EVIDENCE_KIND = 'think-news';
/** On the page, and no push: the news never rings. */
export const NEWS_REASON = 'feed_only: news';
/** What starts the last line of a note's body, for a reader with no button. */
export const ARTICLE_LINE = 'The article: ';

export const noteBody = (n: { summary: string; why: string }, url: string): string => `${n.summary}\n\n${n.why}\n\n${ARTICLE_LINE}${url}`;
/** The body without its link line, for a page that has a button. */
export const withoutArticleLine = (body: string): string => body.split('\n').filter((l) => !l.startsWith(ARTICLE_LINE)).join('\n').trimEnd();

export interface ArticleRef {
  /** The story's key on the news desk. */
  key: string;
  url: string;
  /** Its page in his own reader. */
  href: string;
  title: string;
  source: string;
  canonicalUrl: string;
}

export const articleEvidence = (s: { key: string; source: string; id: string; url: string; canonicalUrl: string; title: string }) => ({ kind: NEWS_EVIDENCE_KIND, id: s.key, note: JSON.stringify({ source: s.source, storyId: s.id, url: s.url, canonicalUrl: s.canonicalUrl, title: s.title.slice(0, 200) }) });

export function articleOf(evidence: unknown): ArticleRef | null {
  const e = Array.isArray(evidence) ? (evidence as Array<{ kind?: unknown; id?: unknown; note?: unknown }>).find((x) => x?.kind === NEWS_EVIDENCE_KIND) : null;
  if (typeof e?.note !== 'string' || typeof e.id !== 'string') return null;
  try {
    const v = JSON.parse(e.note) as Record<string, unknown>;
    if (typeof v.url !== 'string' || !/^https?:\/\//i.test(v.url) || typeof v.source !== 'string' || typeof v.storyId !== 'string') return null;
    return { key: e.id, url: v.url, href: `/news/${encodeURIComponent(v.source)}/${encodeURIComponent(v.storyId)}`, title: typeof v.title === 'string' ? v.title : '', source: v.source, canonicalUrl: typeof v.canonicalUrl === 'string' ? v.canonicalUrl : v.url };
  } catch {
    return null;
  }
}
