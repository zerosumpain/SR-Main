// What a reader has said they want more of, and what they never want to see.
//
// PURE, and safe for a client bundle.
//
// John, 2026-12-28: "I want to be able to manually exclude or include topics I'm
// interested in too either through liking articles or specific keywords added or
// removed."
//
// Three things, in the order they win:
//   a topic LEFT OUT hides every story about it, and the desk says how many;
//   a topic FOLLOWED puts a story about it near the top, whatever the graph says;
//   a story marked MORE or LESS like this moves the ones like it, a little.
// Each is the reader's own. A word somebody typed is matched as typed, not by a
// model: when a story is missing, the reason has to be one they can read.

import { wordsOf } from '$lib/daydream/news/news';
import type { Relevance } from './relevance';
import type { NewsStory } from './types';

export interface Topic {
  word: string;
  at: string;
}
export interface Vote {
  key: string;
  title: string;
  /** 1 more like it, -1 less. */
  way: 1 | -1;
  /** What it was about, as far as was known when it was marked. */
  names: string[];
  at: string;
}
export interface Taste {
  follow: Topic[];
  mute: Topic[];
  votes: Vote[];
}

export const NO_TASTE: Taste = { follow: [], mute: [], votes: [] };
export const TOPICS_MAX = 60;
export const VOTES_MAX = 200;
export const WORD_MAX = 60;

const isTopic = (t: unknown): t is Topic => !!t && typeof (t as Topic).word === 'string' && typeof (t as Topic).at === 'string';
const isVote = (v: unknown): v is Vote => !!v && typeof (v as Vote).key === 'string' && typeof (v as Vote).title === 'string' && [1, -1].includes((v as Vote).way) && Array.isArray((v as Vote).names);

/** Stored json, or anything else that was in the row. */
export function readTaste(raw: unknown): Taste {
  const o = (raw ?? {}) as Partial<Record<keyof Taste, unknown>>;
  const list = <T>(v: unknown, ok: (x: unknown) => x is T): T[] => (Array.isArray(v) ? v.filter(ok) : []);
  return { follow: list(o.follow, isTopic), mute: list(o.mute, isTopic), votes: list(o.votes, isVote) };
}

/** A topic as it is kept, or null when there is nothing in it to match. */
export function cleanWord(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const word = raw.replace(/\s+/g, ' ').trim().replace(/^["'“‘]+|["'”’.,;:]+$/g, '').slice(0, WORD_MAX).trim();
  return word.length >= 2 && /[\p{L}\p{N}]/u.test(word) ? word : null;
}

const same = (a: string, b: string): boolean => a.toLowerCase() === b.toLowerCase();

/** Whole words, either case, one or several of it: "tariff" is in "Tariffs", and "rust" is not in "trusted". */
function matcher(word: string): RegExp {
  const body = word.toLowerCase().replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/ /g, '[\\s-]+');
  return new RegExp(`(?<![\\p{L}\\p{N}])${body}(?:s|es|['’]s)?(?![\\p{L}\\p{N}])`, 'iu');
}

type Read = Pick<NewsStory, 'title' | 'summary' | 'tags' | 'domain' | 'sourceLabel'>;
const headOf = (s: Read): string => [s.title, s.tags.join(' , '), s.domain, s.sourceLabel].join('\n');

export interface Topics {
  followed(s: Read): string[];
  /** The headline, tags and where it is from. Not the summary: a passing mention is no reason to hide a story. */
  muted(s: Read): string | null;
  /** Whether a passage says one of the topics left out. */
  mutedIn(text: string): boolean;
}

/** The words made ready once, for a whole desk of stories. */
export function topicsOf(taste: Taste): Topics {
  const follow = taste.follow.map((t) => ({ word: t.word, re: matcher(t.word) }));
  const mute = taste.mute.map((t) => ({ word: t.word, re: matcher(t.word) }));
  return {
    followed: (s) => { const text = `${headOf(s)}\n${s.summary}`; return follow.filter((t) => t.re.test(text)).map((t) => t.word); },
    muted: (s) => { const text = headOf(s); return mute.find((t) => t.re.test(text))?.word ?? null; },
    mutedIn: (text) => mute.some((t) => t.re.test(text)),
  };
}

// ── Changing it ─────────────────────────────────────────────────────────────

/** Follow it or leave it out. On one list it comes off the other. */
export function withTopic(taste: Taste, list: 'follow' | 'mute', word: string, at: string): Taste {
  const without = withoutTopic(taste, word);
  return { ...without, [list]: [{ word, at }, ...without[list]].slice(0, TOPICS_MAX) };
}
export const withoutTopic = (taste: Taste, word: string): Taste => ({
  ...taste,
  follow: taste.follow.filter((t) => !same(t.word, word)),
  mute: taste.mute.filter((t) => !same(t.word, word)),
});

/** Marked again the same way, the mark comes off. */
export function withVote(taste: Taste, vote: Vote): Taste {
  const had = taste.votes.find((v) => v.key === vote.key);
  const others = taste.votes.filter((v) => v.key !== vote.key);
  return { ...taste, votes: had?.way === vote.way ? others : [vote, ...others].slice(0, VOTES_MAX) };
}
export const withoutVote = (taste: Taste, key: string): Taste => ({ ...taste, votes: taste.votes.filter((v) => v.key !== key) });

// ── What it does to a desk ──────────────────────────────────────────────────

/** Followed is as good as the graph's surest answer. */
const FOLLOWED = 0.95;
/** The most one mark can move a story like it. */
const NUDGE = 0.25;
/** Two headlines have to share this much before one says anything about the other. */
const ALIKE = 0.25;

function alike(a: ReadonlySet<string>, b: ReadonlySet<string>): number {
  if (!a.size || !b.size) return 0;
  let shared = 0;
  for (const w of a) if (b.has(w)) shared++;
  return shared / Math.sqrt(a.size * b.size);
}

/** How far the marks move this story: the nearest one each way, not the sum, or ten likes would swamp everything. */
export function nudgeOf(story: Pick<NewsStory, 'title'>, names: readonly string[], votes: readonly Vote[]): number {
  const words = wordsOf(story.title);
  const best = { 1: 0, [-1]: 0 } as Record<1 | -1, number>;
  for (const v of votes) {
    const near = v.names.some((n) => names.some((m) => same(m, n))) ? 0.8 : alike(words, wordsOf(v.title));
    if (near >= ALIKE) best[v.way] = Math.max(best[v.way], near);
  }
  return Number((NUDGE * (best[1] - best[-1])).toFixed(3));
}

/** What the graph said of a story, and then what the reader did. */
export function withTaste(story: NewsStory, r: Relevance | null, taste: Taste, topics: Topics): Relevance | null {
  const followed = topics.followed(story);
  const nudge = nudgeOf(story, r?.names ?? [], taste.votes);
  if (!followed.length && !nudge) return r;
  const base = Math.max(r?.score ?? 0, followed.length ? FOLLOWED : 0);
  const score = Number(Math.min(1, Math.max(0, base + nudge)).toFixed(3));
  if (followed.length) return { score, names: [...new Set([...followed, ...(r?.names ?? [])])].slice(0, 3), why: `You follow ${followed.slice(0, 2).join(' and ')}.`, judged: true, followed: true };
  return { score, names: r?.names ?? [], why: r?.why || (nudge > 0 ? 'It is like a story you wanted more of.' : ''), judged: r?.judged ?? false };
}

const NOT_A_TOPIC = new Set(['hn', 'show', 'ask', 'launch', 'the', 'and', 'for', 'with', 'how', 'why', 'what', 'when', 'who', 'new', 'you', 'your', 'our', 'its', 'are', 'not', 'from', 'pdf', 'video']);

/** What a headline could be followed or left out for: what it was read as being about, then the names in it. */
export function topicsIn(title: string, names: readonly string[]): string[] {
  const out = new Map<string, string>();
  for (const name of names) out.set(name.toLowerCase(), name);
  // Words next to each other with capitals are one name: "Home Assistant", not two topics.
  for (const m of title.matchAll(/(?<![\p{L}\p{N}])\p{Lu}[\p{L}\p{N}+#]*(?: \p{Lu}[\p{L}\p{N}+#]*){0,2}/gu)) {
    const words = m[0].split(' ');
    while (words.length && NOT_A_TOPIC.has(words[0].toLowerCase())) words.shift();
    // The first word of a headline has a capital whatever it is, so alone it says nothing unless it has two.
    if (!words.length || (m.index === 0 && words.length === 1 && !/\p{Lu}.*\p{Lu}/u.test(words[0]))) continue;
    const said = words.join(' ');
    if (said.length >= 3 || /^\p{Lu}{2}$/u.test(said)) out.set(said.toLowerCase(), said);
  }
  return [...out.values()].slice(0, 6);
}

/** Names that keep turning up in what they liked and are on neither list: something to press rather than type. */
export function suggestTopics(taste: Taste, limit = 6): string[] {
  const held = [...taste.follow, ...taste.mute].map((t) => t.word.toLowerCase());
  const seen = new Map<string, { said: string; n: number }>();
  for (const v of taste.votes.filter((x) => x.way === 1))
    for (const said of topicsIn(v.title, v.names)) seen.set(said.toLowerCase(), { said, n: (seen.get(said.toLowerCase())?.n ?? 0) + 1 });
  return [...seen.entries()]
    .filter(([k]) => !held.includes(k))
    .sort((a, b) => b[1].n - a[1].n)
    .slice(0, limit)
    .map(([, v]) => v.said);
}
