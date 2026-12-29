// The top of a story's discussion, for the two wires that have one we can read.
//
// Hacker News gives a story's replies in its own ranked order and Lobsters gives
// each a score, so "top" is theirs and not ours. Only the first level: a reply
// to a reply is about the reply.

import { fetchJson, plainText } from './sources';
import type { NewsStory } from './types';

const HN_ITEM = 'https://hacker-news.firebaseio.com/v0/item';
export const COMMENTS_READ = 14;

interface HackerNewsNode { kids?: number[]; text?: string; dead?: boolean; deleted?: boolean }
interface LobstersThread { comments?: Array<{ comment_plain?: string; score?: number; depth?: number; is_deleted?: boolean; is_moderated?: boolean }> }

const one = (text: string, max: number): string => {
  const flat = text.replace(/\s+/g, ' ').trim();
  return flat.length <= max ? flat : `${flat.slice(0, max - 1).replace(/\s+\S*$/, '')}…`;
};

async function hackerNews(id: string): Promise<string[]> {
  const story = await fetchJson<HackerNewsNode | null>(`${HN_ITEM}/${id}.json`);
  const kids = (story?.kids ?? []).filter(Number.isInteger).slice(0, COMMENTS_READ);
  const got = await Promise.allSettled(kids.map((kid) => fetchJson<HackerNewsNode | null>(`${HN_ITEM}/${kid}.json`)));
  return got.flatMap((r) => (r.status === 'fulfilled' && r.value && !r.value.dead && !r.value.deleted ? [plainText(r.value.text)] : []));
}

async function lobsters(id: string): Promise<string[]> {
  const thread = await fetchJson<LobstersThread>(`https://lobste.rs/s/${id}.json`);
  return (thread.comments ?? [])
    .filter((c) => !c.depth && !c.is_deleted && !c.is_moderated)
    .sort((a, b) => (b.score ?? 0) - (a.score ?? 0))
    .slice(0, COMMENTS_READ)
    .map((c) => plainText(c.comment_plain));
}

/** Where a story is being discussed: its own wire, or one it was merged with. */
export function discussionOf(story: Pick<NewsStory, 'source' | 'id' | 'commentCount' | 'own' | 'alsoOn'>): { wire: 'hacker-news' | 'lobsters'; id: string; count: number } | null {
  const own = story.source === 'hacker-news' || story.source === 'lobsters' ? [{ wire: story.source, id: story.id, count: story.own?.commentCount ?? story.commentCount }] : [];
  const also = story.alsoOn.flatMap((a) => {
    const id = a.source === 'hacker-news' ? /[?&]id=(\d{1,12})\b/.exec(a.discussionUrl)?.[1] : a.source === 'lobsters' ? /\/s\/([a-z0-9]{6})\b/i.exec(a.discussionUrl)?.[1] : undefined;
    return id && (a.source === 'hacker-news' || a.source === 'lobsters') ? [{ wire: a.source, id, count: a.commentCount }] : [];
  });
  return [...own, ...also].sort((a, b) => b.count - a.count)[0] ?? null;
}

/** Best first, each cut to `max`. Empty when there is nothing to read, or the wire would not say. */
export async function topComments(story: Parameters<typeof discussionOf>[0], max: number): Promise<{ comments: string[]; count: number }> {
  const at = discussionOf(story);
  if (!at || !at.count) return { comments: [], count: 0 };
  try {
    const texts = await (at.wire === 'hacker-news' ? hackerNews(at.id) : lobsters(at.id));
    return { comments: texts.map((t) => one(t, max)).filter((t) => t.length >= 20), count: at.count };
  } catch (err) {
    console.error('[news] the comments could not be read:', err instanceof Error ? err.message : err);
    return { comments: [], count: at.count };
  }
}
