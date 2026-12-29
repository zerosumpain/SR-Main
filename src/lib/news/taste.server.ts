// A reader's topics and marks, kept. One row a reader in `app_settings`, beside
// their last visit. Read straight off the table: `getSetting` holds a value for
// half a minute, and the page after a topic is added must already have it.

import { eq, inArray } from 'drizzle-orm';
import { db } from '$lib/db';
import { appSettings } from '$lib/db/schema';
import type { NewsSource } from '$lib/constants/news-sources';
import { getOwnerEmails } from '$lib/server/access';
import { loadVerdicts } from './relevance.server';
import { getNewsStory } from './sources';
import { currentWire } from './store';
import { NO_TASTE, cleanWord, topicsIn, readTaste, suggestTopics, topicsOf, withoutTopic, withoutVote, withTopic, withVote, type Taste } from './taste';

const keyFor = (ownerKey: string): string => `news.taste.${ownerKey}`;

/** Never throws: a desk without somebody's topics is better than no desk. */
export async function loadTaste(ownerKey: string): Promise<Taste> {
  try {
    const [row] = await db.select({ value: appSettings.value }).from(appSettings).where(eq(appSettings.key, keyFor(ownerKey))).limit(1);
    return readTaste(row?.value);
  } catch (err) {
    console.error('[news] could not load topics:', err instanceof Error ? err.message : err);
    return NO_TASTE;
  }
}

/** The owner's, under every address he signs in with. For the timed read, which has no session. */
export async function loadOwnerTaste(): Promise<Taste> {
  const keys = [...getOwnerEmails(), 'local-owner'].map(keyFor);
  const rows = await db.select({ value: appSettings.value }).from(appSettings).where(inArray(appSettings.key, keys));
  const all = rows.map((r) => readTaste(r.value));
  return { follow: all.flatMap((t) => t.follow), mute: all.flatMap((t) => t.mute), votes: all.flatMap((t) => t.votes) };
}

/** Under a lock: two quick taps on a phone are two requests, and the second must not undo the first. */
async function change(ownerKey: string, how: (taste: Taste) => Taste): Promise<Taste> {
  const key = keyFor(ownerKey);
  return db.transaction(async (tx) => {
    await tx.insert(appSettings).values({ key, value: NO_TASTE }).onConflictDoNothing({ target: appSettings.key });
    const [row] = await tx.select({ value: appSettings.value }).from(appSettings).where(eq(appSettings.key, key)).for('update');
    const next = how(readTaste(row?.value));
    await tx.update(appSettings).set({ value: next, updatedAt: new Date() }).where(eq(appSettings.key, key));
    return next;
  });
}

export interface Marked {
  /** What stands now: 0 when the mark came off. */
  vote: 1 | -1 | 0;
  /** What could be followed, or left out, because of it. None already on a list. */
  topics: string[];
}

/** "more" and "less" on a story, for both doors. */
export async function markStory(ownerKey: string, source: NewsSource, id: string, way: 1 | -1, ownerData: boolean): Promise<Marked> {
  const [story, verdicts] = await Promise.all([getNewsStory(source, id), ownerData ? loadVerdicts().catch(() => null) : null]);
  const names = verdicts?.[story.key]?.names ?? [];
  const next = await change(ownerKey, (t) => withVote(t, { key: story.key, title: story.title, way, names, at: new Date().toISOString() }));
  const vote = next.votes.find((v) => v.key === story.key)?.way ?? 0;
  const held = new Set([...next.follow, ...next.mute].map((t) => t.word.toLowerCase()));
  return { vote, topics: vote ? topicsIn(story.title, names).filter((t) => !held.has(t.toLowerCase())) : [] };
}

export interface TopicList {
  follow: Array<{ word: string; stories: number }>;
  mute: Array<{ word: string; stories: number }>;
  marks: Array<{ key: string; title: string; way: 1 | -1 }>;
  suggestions: string[];
}

/** Their lists, and how many stories on the wires now each one is moving or hiding. */
export async function topicList(taste: Taste): Promise<TopicList> {
  const { stories } = await currentWire().catch(() => ({ stories: [] }));
  const topics = topicsOf(taste);
  const count = new Map<string, number>();
  for (const s of stories) {
    const hidden = topics.muted(s);
    for (const word of hidden ? [hidden] : topics.followed(s)) count.set(word, (count.get(word) ?? 0) + 1);
  }
  const told = (list: Taste['follow']) => list.map((t) => ({ word: t.word, stories: count.get(t.word) ?? 0 }));
  return { follow: told(taste.follow), mute: told(taste.mute), marks: taste.votes.slice(0, 40).map(({ key, title, way }) => ({ key, title, way })), suggestions: suggestTopics(taste) };
}

/** One change off a request, and the lists after it. A string is why it was refused. */
export async function changeTopics(ownerKey: string, body: unknown): Promise<TopicList | string> {
  const o = (body ?? {}) as Record<string, unknown>;
  if (o.op === 'unmark') return typeof o.key === 'string' ? topicList(await change(ownerKey, (t) => withoutVote(t, o.key as string))) : 'Which story?';
  const word = cleanWord(o.word);
  if (!word) return 'Type a word or a name of two letters or more.';
  if (o.op === 'follow' || o.op === 'mute') { const list = o.op; return topicList(await change(ownerKey, (t) => withTopic(t, list, word, new Date().toISOString()))); }
  if (o.op === 'remove') return topicList(await change(ownerKey, (t) => withoutTopic(t, word)));
  return 'Unknown change.';
}
