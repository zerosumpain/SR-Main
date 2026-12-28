// src/lib/site-review/asks.ts
//
// What he has asked Claude Code for, made safe to read. PURE.
//
// The best evidence of what the site needs is what he keeps asking for by hand.
// He agreed to the OPENING REQUEST and nothing else of a session, with secrets
// taken out first (23 December 2026). Openers are typed in a hurry, and a login
// written out in a plain sentence is something no key pattern can see, so a
// sentence that talks about a password goes whole, and so does the one after it.

import { redactSensitive } from '$lib/security/sensitive';

export const MAX_ASK_CHARS = 500;

const PASSWORD = /\b(?:pass ?(?:word|wd|code|phrase)s?|pwd|pw|credentials?|log ?in details)\b/i;
/** "the token is X", "secret: X", "api key X9f…": the value goes, the words stay. */
const NAMED_VALUE = /\b(tokens?|secrets?|api[ _-]?keys?|keys?|pins?|user ?names?)(\s*(?:is|are|was|=|:|->)\s*)["'`]?[^\s"'`,;]+/gi;
const URL_LOGIN = /\/\/[^/\s:@]+:[^@\s/]+@/g;
/** A run of letters, digits and symbols that no English word looks like. */
const CODE_LIKE = /(?<![\w/.-])(?=[^\s/]*\d)(?=[^\s/]*[a-z])(?=[^\s/]*[A-Z])(?=[^\s/]*[!$%^&*#?~+=])[^\s/]{8,}/g;

export function stripSecrets(text: string): string {
  const parts = text.replace(URL_LOGIN, '//[removed]@').split(/(?<=[.!?])\s+|\n+/);
  const kept: string[] = [];
  let skip = false;
  for (const p of parts) {
    const hit = PASSWORD.test(p);
    if (hit || skip) {
      if (kept.at(-1) !== '[removed]') kept.push('[removed]');
    } else kept.push(p);
    skip = hit;
  }
  return redactSensitive(kept.join(' ').replace(NAMED_VALUE, '$1$2[removed]').replace(CODE_LIKE, '[removed]'));
}

/** One opener as the reviewer sees it: secrets out, tags and pastes out, short. */
export function cleanAsk(raw: string | null | undefined): string | null {
  // Openers a machine wrote: a monitor's report, a task file, a compaction notice.
  if (!raw || /^\s*(?:\[|\/tmp\/|Caveat:|This session is being continued)/.test(raw)) return null;
  const said = raw
    .replace(/<pasted_content\b[\s\S]*?(?:<\/pasted_content[^>]*>|$)/g, ' ')
    .replace(/<([a-z][\w-]*)[^>]*>[\s\S]*?<\/\1>/gi, ' ')
    .replace(/<[^>]*>/g, ' ');
  // Before the cut: a secret must not survive by losing the word that names it.
  const text = stripSecrets(said).replace(/\s+/g, ' ').trim().slice(0, MAX_ASK_CHARS);
  return text.replace(/\[removed\]/g, '').trim().length >= 12 ? text : null;
}

export interface Place {
  id: string;
  title: string;
  repo: string;
  paths: string[];
}

/**
 * The repository he names, the first if there are several. Only a name no
 * sentence would hold by chance: `SR-Infra` and `beds_analysis`, never `steps`.
 */
export function namedRepository(text: string, names: readonly string[]): string | null {
  const found = names
    .filter((n) => /[-_]/.test(n))
    .map((n) => ({ n, at: text.search(new RegExp(`(?<![\\w/-])${n}(?![\\w-])`, 'i')) }))
    .filter((f) => f.at >= 0)
    .sort((a, b) => a.at - b.at);
  return found[0]?.n ?? null;
}

/** Names he uses that no title carries. */
const ALIASES: Record<string, RegExp> = {
  '/': /\b(?:front|landing|home) ?page|\bposters?\b/i,
  '/home': /\bhome assistant\b/i,
  '/jkai/daydreams': /\bday ?dream/i,
  '/releases/work': /\bjkai\/develop\b|\b(?:site|claude code) queue\b|\bpull requests? page\b|\b(?:site )?backlog page\b/i,
  '/projects/policy-engine': /\bpolicy (?:analysis|engine)\b/i,
  '/admin/estate/design-system/studio': /\bdesign (?:system|studio)\b/i,
};
/** Title words too ordinary to place anything by themselves. */
const ORDINARY = new Set(['page', 'home', 'house', 'admin', 'now', 'design', 'activity', 'projects', 'project', 'writing', 'shipped', 'editor', 'notes', 'sources', 'develop', 'prompts', 'public', 'experience', 'google', 'games', 'today', 'work', 'builds', 'memory', 'family', 'the']);

/** The surface a piece of text names most exactly, or null. */
export function placeText<P extends Place>(text: string, places: readonly P[]): P | null {
  let best: P | null = null;
  let length = 0;
  const t = text.toLowerCase();
  for (const p of places) {
    const path = p.paths[0] ?? '';
    const names = [p.title.replace(/^iPhone: /, 'iphone '), path.split('/').pop()!.replace(/-/g, ' ')].map((n) => n.toLowerCase()).filter((n) => n.length > 3 && !ORDINARY.has(n));
    if (path.length > 1 && t.includes(path)) names.push(path);
    for (const n of names) if (n.length > length && new RegExp(`(?<![\\w])${n.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`).test(t)) ((best = p), (length = n.length));
    const alias = ALIASES[path]?.exec(text);
    if (alias && alias[0].length > length) ((best = p), (length = alias[0].length));
  }
  return best;
}

/**
 * Where an ask belongs. The pages the session went on to change are better
 * evidence than its words, and a repository with one surface settles it alone.
 */
export function placeAsk<P extends Place>(ask: { repo: string | null; text: string; changed: readonly (P | null)[] }, places: readonly P[]): P | null {
  const own = ask.repo ? places.filter((p) => p.repo.toLowerCase() === ask.repo!.toLowerCase()) : [];
  if (own.length === 1) return own[0];
  const named = placeText(ask.text, places);
  if (named) return named;
  const tally = new Map<P, number>();
  for (const c of ask.changed) if (c) tally.set(c, (tally.get(c) ?? 0) + 1);
  const top = [...tally].sort((a, b) => b[1] - a[1])[0];
  return top ? top[0] : null;
}
