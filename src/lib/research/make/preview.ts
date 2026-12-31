/** What a tile shows of a made thing without opening it. PURE. */
import { MARKS } from '../marks';
import type { ArtefactContent } from '../types';

export type Preview =
  | { type: 'html' | 'markdown'; text: string }
  | { type: 'svg'; alt: string }
  | { type: 'chapters'; chapters: string[]; minutes: number }
  | null;

const ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', '#39': "'", '#x27': "'", nbsp: ' ' };
const short = (s: string) => {
  const t = s.replace(/\s+/g, ' ').trim();
  return t.length > 260 ? `${t.slice(0, 260).replace(/\s\S*$/, '')}…` : t;
};

/** A page's own first words. Only text comes back, which the tile shows as text. */
const pageWords = (html: string) =>
  short(
    (html.split(/<\/h1>/i)[1] ?? html)
      .replace(/<(style|script|title|sup)\b[\s\S]*?<\/\1>/gi, '')
      .replace(/<p class="made">[\s\S]*?<\/p>/i, '')
      .replace(/<[^>]+>/g, ' ')
      .replace(/&(amp|lt|gt|quot|#39|#x27|nbsp);/g, (_, e: string) => ENTITIES[e]),
  );

const markdownWords = (md: string) =>
  short(
    md
      .replace(/^#{1,6}\s.*$/gm, '')
      .replace(/^Prepared .* from research done on this site\.$/m, '')
      .replace(MARKS, '')
      .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
      .replace(/[*_`|>]+/g, ''),
  );

/** Read aloud at an easy pace. */
const WORDS_A_MINUTE = 150;

export function previewOf(content: ArtefactContent | null): Preview {
  if (!content) return null;
  if (content.type === 'html') return { type: 'html', text: pageWords(content.html) };
  if (content.type === 'svg') return { type: 'svg', alt: content.alt };
  if (content.type === 'markdown') return { type: 'markdown', text: markdownWords(content.markdown) };
  const words = content.chapters.reduce((n, c) => n + c.text.split(/\s+/).filter(Boolean).length, 0);
  return { type: 'chapters', chapters: content.chapters.map((c) => c.title), minutes: Math.max(1, Math.round(words / WORDS_A_MINUTE)) };
}
