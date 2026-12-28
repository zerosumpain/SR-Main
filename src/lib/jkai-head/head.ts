// src/lib/jkai-head/head.ts
//
// What jkai's head has to say, in words. PURE: `head.server.ts` reads it. What
// is being thought over in his chats is SR-Jkai-Core's, read by the page itself
// at `/api/jkai/thinking` (`client.ts`).

import type { Dreaming } from '$lib/daydream/dreaming.server';
import type { WaitingItem } from '$lib/today/waiting';

export interface HeadSays {
  id: string;
  /** `ask`: he is holding for an answer. `told`: something he found. `dream`: what he is at. */
  kind: 'ask' | 'told' | 'dream';
  title: string;
  text: string;
  at: string | null;
  href: string;
  /** A `dream` that is his own question being worked on. */
  asked?: boolean;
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
  return { id: i.id, kind, title: i.title, text: found ?? i.detail ?? '', at: i.at, href: here(chat ?? i.href, '/drive?tab=attention'), ...(i.kind === 'cut' ? { upset: true } : {}) };
}

export function headSays(i: { asks: readonly WaitingItem[]; found: readonly WaitingItem[]; dream: Dreaming | null }): HeadSays[] {
  const { dream } = i;
  return [
    ...i.asks.map((a) => say(a, 'ask')),
    ...i.found.map((f) => say(f, 'told')),
    ...(dream ? [{ id: `dream:${dream.name}:${dream.since}`, kind: 'dream' as const, title: DREAMS[dream.name] ?? 'Having a think', text: '', at: dream.since, href: '/jkai/daydreams' }] : []),
  ];
}
