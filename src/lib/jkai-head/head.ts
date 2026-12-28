// src/lib/jkai-head/head.ts
//
// What jkai's head has to say, in words. PURE: `head.server.ts` reads it. What
// is being thought over in his chats is SR-Jkai-Core's, read by the page itself
// at `/api/jkai/thinking` (`client.ts`).

import type { Dreaming } from '$lib/daydream/dreaming.server';
import type { WaitingItem } from '$lib/today/waiting';
import { rich, type Rich } from './rich';

export interface HeadSays {
  id: string;
  /** `ask`: he is holding for an answer. `told`: something he found. `dream`: what he is at. */
  kind: 'ask' | 'told' | 'dream';
  title: string;
  text: string;
  /** The same with its tables, lists and links. */
  rich?: Rich[];
  at: string | null;
  href: string;
  /** A `dream` that is his own question being worked on. */
  asked?: boolean;
  /** It is a chat turn: an answer, or one on its way. */
  chat?: boolean;
  /** Something went wrong: he looks it. */
  upset?: boolean;
}

const DREAMS: Record<string, string> = {
  'daydream-think': 'Going over your days for something worth telling you',
  'daydream-joined': 'Looking for things that belong together',
  'daydream-mail': 'Reading through your email',
  'daydream-brief': 'Writing your briefing',
  'daydream-news': 'Reading the news',
  'daydream-notebook': 'Going through your notebook',
  'daydream-memory': 'Sorting out what I remember',
  'daydream-habits': 'Looking at your habits',
  'daydream-here': 'Looking at what is near you',
  'daydream-improve': 'Working out how to be better at this',
  'daydream-propose': 'Working up a suggestion',
  'daydream-features': 'Thinking of things to build',
  'daydream-site-review': 'Looking over the site',
};

/** On this site, or nothing: the head never sends him elsewhere. */
const here = (href: string | undefined, otherwise: string): string => (href && /^\/(?!\/)/.test(href) ? href : otherwise);

function say(i: WaitingItem, kind: 'ask' | 'told'): HeadSays {
  const found = i.rows.find((r) => r.label === 'What it found')?.value;
  const chat = i.thread ? `/jkai?c=${encodeURIComponent(i.thread)}` : undefined;
  const words = found ?? i.detail ?? '';
  return { id: i.id, kind, title: i.title, text: words, ...(words ? { rich: rich(words) } : {}), at: i.at, href: here(chat ?? i.href, '/drive?tab=attention'), ...(i.kind === 'cut' ? { upset: true } : {}) };
}

export function headSays(i: { asks: readonly WaitingItem[]; found: readonly WaitingItem[]; dream: Dreaming | null }): HeadSays[] {
  const { dream } = i;
  return [
    ...i.asks.map((a) => say(a, 'ask')),
    ...i.found.map((f) => say(f, 'told')),
    ...(dream ? [{ id: `dream:${dream.name}:${dream.since}`, kind: 'dream' as const, title: DREAMS[dream.name] ?? 'Having a think', text: '', at: dream.since, href: '/jkai/daydreams' }] : []),
  ];
}

/** One of his chat turns, as `head.server.ts` reads it. */
export interface ChatTurn {
  jobId: string;
  thread: string;
  status: string;
  question: string;
  answer: string;
  startedAt: string;
  endedAt: string | null;
}
/** What the page needs to know whether he saw it end: only it knows when he left the chat. */
export type ChatSays = HeadSays & { started: string; ended: string | null };

const plain = (md: string, max: number): string => {
  const t = md
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/!\[[^\]]*\]\([^)]*\)/g, '')
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/^\s{0,3}(?:#{1,6}|>)\s+/gm, '')
    .replace(/\*\*|__|`/g, '')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
  return t.length > max ? `${t.slice(0, max - 1).trimEnd()}…` : t;
};

/** A turn holding for an answer is left out: it is among his questions already. */
export function chatSays(turns: readonly ChatTurn[]): ChatSays[] {
  return turns.flatMap((t): ChatSays[] => {
    const about = { title: plain(t.question, 140).replace(/\s+/g, ' ') || 'What you asked', href: `/jkai?c=${encodeURIComponent(t.thread)}`, chat: true, started: t.startedAt, ended: t.endedAt };
    if (t.status === 'running') return [{ ...about, id: `chat:now:${t.jobId}`, kind: 'dream', text: '', at: t.startedAt, asked: true }];
    if (t.status === 'done') return [{ ...about, id: `chat:${t.jobId}`, kind: 'told', text: plain(t.answer, 200) || 'Your answer is ready.', ...(t.answer.trim() ? { rich: rich(t.answer) } : {}), at: t.endedAt }];
    if (t.status === 'error' || t.status === 'interrupted') return [{ ...about, id: `chat:${t.jobId}`, kind: 'told', text: 'That stopped before it finished. The chat shows how far it got.', at: t.endedAt, upset: true }];
    return [];
  });
}

/** A chat he can go back to. */
export interface RecentChat {
  id: string;
  title: string;
  at: string;
}
