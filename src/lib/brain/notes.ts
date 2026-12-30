// src/lib/brain/notes.ts
//
// One note and Sunday's round-up, as their own pages show them (`NotePage`,
// `RoundUpPage`). PURE: what is read and pressed is `notes.server.ts`.

import { sourceText, type SourceLine } from '$lib/daydream/think/explain';
import type { FeedNote } from '$lib/daydream/think/notes';
import { threadHref, type Thinking } from '$lib/daydream/proposals/proposal';
import type { RoundUp } from './roundup';
import type { NoteOp, NotePage, RoundUpPage } from './types';

export const NOTE_GONE = 'That note is not there.';
export const NOTE_OPS: readonly NoteOp[] = ['do', 'undo', 'useful', 'no', 'never', 'allow'];
export const isNoteOp = (v: unknown): v is NoteOp => (NOTE_OPS as readonly unknown[]).includes(v);

/** A light or switch by its name, not its id. */
export const plainWords = (s: string): string => s.replace(/\b(?:light|switch)\.([a-z0-9_]+)\b/g, (_, name: string) => name.replace(/_/g, ' '));

export interface NotePress {
  /** Which of the two carries it out: the note's solution, or "Do it for me". */
  via: 'solve' | 'act';
  press: NonNullable<NotePage['press']>;
}

/** The one press. What has been done comes first, then the solution, then the step. Opening a page is a link, not a press. */
export function pressOf(n: Pick<FeedNote, 'solution' | 'act' | 'verdict'>): NotePress | null {
  const s = n.solution && n.solution.kind !== 'open' ? n.solution : null;
  const a = n.act;
  const turnedDown = n.verdict === 'not_useful' || n.verdict === 'never_kind';
  const acted = a?.status === 'done' || a?.status === 'sent';
  if (s && (s.state === 'done' || (!acted && !turnedDown))) {
    const done = s.state === 'done' ? plainWords(s.message ?? 'Done.') : null;
    return { via: 'solve', press: { label: s.label, what: plainWords(s.explain), done, undo: s.undoable } };
  }
  if (a && (acted || !turnedDown)) {
    return { via: 'act', press: { label: 'Do it for me', what: a.label, done: acted ? a.label : null, undo: acted && a.undoable } };
  }
  return null;
}

/** A source in words. One nobody has named comes through as its tool's own name, in lower case. */
const sourceWords = (s: SourceLine): string => (s.label[0] === s.label[0]?.toLowerCase() ? 'Something else it read' : plainWords(sourceText(s)));

function sourcesOf(n: FeedNote): NotePage['sources'] {
  const out = n.sources.map((s) => ({ text: sourceWords(s), href: s.href ?? null }));
  if (n.solution?.kind === 'open' && n.solution.href) out.push({ text: n.solution.label, href: n.solution.href });
  if (n.act?.status === 'done' && n.act.draft) out.push({ text: 'Read and send the draft in Gmail', href: n.act.draft.gmailUrl });
  return out;
}

function thinkingOf(t: Thinking | null): NotePage['thinking'] {
  if (!t || t.state === 'failed') return null;
  const href = t.threadId ? threadHref(t.threadId) : null;
  if (t.state === 'ready') return { state: 'ready', text: 'Thought through. What it says here is where that ended up.', href };
  if (t.state === 'leave') return { state: 'left', text: `Thought through, and best left. ${t.why}`.trim(), href };
  if (t.state === 'asked') return { state: 'going', text: 'Next to be thought through.', href };
  return { state: 'going', text: t.question ? `Being thought through: ${t.question}` : 'Being thought through.', href };
}

const VERDICTS: Record<string, NotePage['verdict']> = { useful: 'useful', not_useful: 'no', never_kind: 'never' };

export function notePage(n: FeedNote, ambition: NotePage['ambition']): NotePage {
  const next = n.next ? plainWords(n.next) : null;
  return {
    id: n.id,
    title: n.title,
    at: n.createdAt,
    ambition,
    text: plainWords(n.summary),
    next,
    until: n.until ?? null,
    stale: n.stale?.why ?? null,
    sources: sourcesOf(n),
    check: n.check?.why ? plainWords(n.check.why) : null,
    thinking: thinkingOf(n.thinking),
    press: pressOf(n)?.press ?? null,
    verdict: VERDICTS[n.verdict ?? ''] ?? null,
    ask: `Talk me through this: “${n.title}”.${next ? ` It suggests: ${next}` : ''}`,
    replaces: n.replaces.map(({ id, title }) => ({ id, title })),
  };
}

/** `r` is null until there has been one. */
export function roundUpPage(r: RoundUp | null, kept: ReadonlyArray<{ id: string; title: string }>): RoundUpPage {
  const note = ({ id, title }: { id: string; title: string }) => ({ id, title });
  const held = kept.map(note);
  if (!r) return { at: null, ambitions: [], plans: [], best: [], more: 0, rest: [], mail: 0, site: [], held };
  return {
    held,
    at: r.at,
    ambitions: r.ambitions.map((a) => ({ id: a.id, words: a.words, lines: a.lines, notes: a.notes.map(note) })),
    plans: r.plans,
    best: r.best.map(note),
    more: r.more,
    rest: (r.rest ?? []).map((n) => ({ id: n.id, title: n.title })),
    mail: r.mail,
    site: r.site,
  };
}
