/** Is this about the question? Word counting, so it is quick, repeatable and cannot be talked round. PURE. */
import { chunkText } from '$lib/rag/chunk';
import { credibilityBonus, scopeAdmits, type ResearchScope } from '$lib/deepdive/scope';
import type { Candidate } from '../types';
import { documentKey } from '../url';

const STOP = new Set(
  ('the and for with from that this what when where which who whom whose how why are was were been being does did has have had can could would should will may might must ' +
   'into onto over under about after before between than then them they their there these those its our your you his her him she not but nor any all some such only also ' +
   'more most much many very just like make made get use used using best good new find look tell show work works way ways people thing things').split(' '),
);

/** Crude on purpose: enough for "schools" to meet "school" and "rising" to meet "rise". */
export const stem = (word: string): string => {
  let w = word.toLowerCase().replace(/['\u2019]s$/, '');
  if (w.length > 4) w = w.replace(/ies$/, 'y').replace(/(ing|ed|ly)$/, '');
  if (w.length > 3) w = w.replace(/([^s])s$/, '$1');
  return w.length > 3 ? w.replace(/e$/, '') : w;
};

const wordsOf = (text: string) => text.match(/[\p{L}\p{N}]+(?:['\u2019][\p{L}]+)?/gu) ?? [];

/** The words that carry a question, each once. */
export function terms(...texts: Array<string | null | undefined>): string[] {
  const out = new Set<string>();
  for (const t of texts) for (const w of wordsOf(t ?? '')) if (w.length > 2 && !STOP.has(w.toLowerCase())) out.add(stem(w));
  return [...out];
}

/** How many of the question's words appear. */
export function hits(question: string[], text: string): number {
  const have = new Set(wordsOf(text).map(stem));
  return question.filter((t) => have.has(t)).length;
}
export const overlap = (question: string[], text: string): number => (question.length ? hits(question, text) / question.length : 0);

/**
 * The candidates worth reading, best first: allowed by the scope, not already
 * had, on the question. The source's own order counts, because it knows more
 * about its shelves than we do.
 */
export function rankCandidates(
  found: Candidate[],
  o: { question: string[]; scope: ResearchScope; have?: Set<string>; take: number },
): Candidate[] {
  const seen = new Set(o.have);
  return found
    .map((c, i) => ({
      c,
      key: documentKey(c.url),
      score: 2 * overlap(o.question, `${c.title} ${c.summary ?? ''}`) + (1 - i / Math.max(1, found.length)) + credibilityBonus(o.scope, c.url) * 4,
    }))
    .filter(({ c }) => scopeAdmits(o.scope, c.url))
    .sort((a, b) => b.score - a.score)
    .filter(({ key }) => !seen.has(key) && seen.add(key))
    .slice(0, o.take)
    .map(({ c }) => c);
}

export const PIECE_CHARS = 20_000;
const PIECE_OVERLAP = 600;
const MAX_PIECES = 3;

/** Overlapping stretches of a long text, the ones nearest the question first. */
export function piecesToRead(text: string, question: string[], max = MAX_PIECES): Array<{ start: number; end: number }> {
  const pieces = chunkText(text, { chunkChars: PIECE_CHARS, overlapChars: PIECE_OVERLAP });
  return pieces
    .map((p, i) => ({ start: p.charStart, end: p.charEnd, score: overlap(question, p.text) + (i === 0 ? 0.15 : 0) - i / 1000 }))
    .sort((a, b) => b.score - a.score)
    .slice(0, max)
    .map(({ start, end }) => ({ start, end }));
}

const URL_IN_TEXT = /https?:\/\/[^\s<>"'\u2018\u2019\u201c\u201d)\]}]+/gi;
/** Buttons and doors, never a page to read. */
const NOT_A_PAGE = /(facebook|twitter|x|linkedin|pinterest|reddit|whatsapp|t)\.(com|me)\/(share|sharer|intent|submit|pin|dialog|login)|\/(log-?in|sign-?in|sign-?up|register|subscribe|cart|checkout|privacy|cookies?|terms)([/?#.]|$)|\.(png|jpe?g|gif|svg|webp|zip|exe|dmg|mp[34])([?#]|$)/i;

/**
 * Addresses written on a page that code thinks worth reading. The page has no
 * say: what is weighed is whether the words around the address, and the address
 * itself, are about the question.
 */
export function linksToFollow(text: string, o: { question: string[]; scope: ResearchScope; from: string; max: number }): string[] {
  const need = Math.min(2, o.question.length);
  if (!need) return [];
  const self = documentKey(o.from);
  const best = new Map<string, { url: string; score: number }>();
  for (const m of text.matchAll(URL_IN_TEXT)) {
    const url = m[0].replace(/[.,;:!?]+$/, '');
    let address: string;
    try {
      const u = new URL(url);
      address = `${u.hostname} ${decodeURIComponent(u.pathname)}`;
    } catch {
      continue;
    }
    if (NOT_A_PAGE.test(url) || !scopeAdmits(o.scope, url)) continue;
    const around = text.slice(Math.max(0, m.index - 160), m.index + m[0].length + 80).replace(URL_IN_TEXT, ' ');
    const near = hits(o.question, around);
    const inAddress = hits(o.question, address.replace(/[-_/.]+/g, ' '));
    // The words nearby are the page's to choose; the address must be about the question too.
    if (near + inAddress < need || inAddress < 1) continue;
    const key = documentKey(url);
    const score = near + 2 * inAddress;
    if (key !== self && score > (best.get(key)?.score ?? 0)) best.set(key, { url, score });
  }
  return [...best.values()].sort((a, b) => b.score - a.score).slice(0, o.max).map((l) => l.url);
}
