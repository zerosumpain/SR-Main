// src/lib/site-review/ask.ts
//
// Something he asks for himself, from the desk or in a chat, on its way into
// Claude Code's queue. PURE: queue.server.ts files it.

import { MAX_DETAIL } from '$lib/jkai/development-brief';

/** A page of his own words. Longer than this is a document, and belongs in Drive. */
export const ASK_MAX = MAX_DETAIL;
const TITLE_MAX = 110;

/** The first thing he said, short enough to be a name: its first line with a word in it, or the first sentence of a long one. */
export function askTitle(text: string): string {
  const lines = text.trim().split('\n');
  const line = (lines.find((l) => /[a-z0-9]/i.test(l)) ?? lines[0]).replace(/^#+\s*/, '').replace(/\s+/g, ' ').trim();
  const said = line.length > TITLE_MAX ? (/^(.{12,}?)[.!?](?:\s|$)/.exec(line)?.[1] ?? line) : line.replace(/[.\s]+$/, '');
  if (said.length <= TITLE_MAX) return said;
  const cut = said.slice(0, TITLE_MAX - 1);
  return `${cut.slice(0, Math.max(cut.lastIndexOf(' '), 60)).trimEnd()}…`;
}

export function askProblem(text: string): string | null {
  const t = text.trim();
  if (!/[a-z0-9].*[a-z0-9]/is.test(t) || t.length < 8) return 'Say what you want changed, in a sentence or more.';
  if (t.length > ASK_MAX) return `Keep it under ${ASK_MAX.toLocaleString('en-GB')} characters. This is ${t.length.toLocaleString('en-GB')}.`;
  return null;
}

/** "behind 3 others", counting only what nobody has started. */
export const lineBehind = (ahead: number): string => (ahead ? `behind ${ahead} ${ahead === 1 ? 'other' : 'others'}` : 'next');

/**
 * The card jkai shows before an ask joins the queue. jkai's own app draws it:
 * the first line says what, and each line after it is "Label: value".
 */
export function askCard(a: { text: string; repo: string; ahead: number; criteria: number; start?: 'now' | 'cannot' }): string {
  return [
    `Ask Claude Code for: ${askTitle(a.text) || 'a change'}`,
    `Brief: ${a.text.trim().length.toLocaleString('en-GB')} characters, ${a.criteria} ${a.criteria === 1 ? 'thing' : 'things'} it must do`,
    `Repository: ${a.repo}, going by the words. The session checks it first`,
    a.start === 'now' ? 'Starts: within a minute, or after the one being built now'
      : `In line: ${lineBehind(a.ahead)}${a.start === 'cannot' ? `. It cannot start by itself: work in ${a.repo} needs a session` : ''}`,
    'Stops at: a pull request, for you to test and merge',
  ].join('\n');
}
