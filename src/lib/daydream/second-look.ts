// src/lib/daydream/second-look.ts
//
// The check every new note goes through before he sees it: what the sceptic's
// answer (`red-team.ts`) does to the note. PURE and client-safe.
//
// John, 2026-12-25: "a second layer of assessment after a suggestion has been
// scored, which then reviews sources in more detail". The first pass finds and
// scores. This one goes back to the sources, the whole email and not its
// summary, tries to knock the note down, and asks what he would lose if nobody
// said it. Four ways out:
//
//   tell   it stands and it matters. It goes on as it would have.
//   page   nobody could settle it. It waits on the page and does not interrupt.
//   held   it is wrong, or it is true and he would shrug. He is not shown it;
//          the Engine page lists it with the reason.
//   as was the check itself failed. On the page, unless time is short.

import { madeUp } from './joined/worth';
import type { RedTeamReview } from './red-team';
import type { NoteCheck } from './looks';
import { ACT_KINDS } from './act/plan';

/** Off every list (`FEED_HELD_REASONS` names what stays on). */
export const HELD_REASON = 'second_look';
/** On the page, and no push. */
export const PAGE_REASON = 'feed_only: second look';
/** Notes checked in one cycle. The rest wait on the page. */
export const CHECKS_MAX = 4;
export const CHECK_TIMEOUT_MS = 100_000;

export type Went = NoteCheck['went'];

/** `review` null: there was no usable answer. `pressing`: a date on it is close. */
export function wentOf(review: Pick<RedTeamReview, 'verdict' | 'matters'> | null, pressing: boolean): Went {
  if (!review) return pressing ? 'tell' : 'page';
  // Said to be wrong and to matter: it cannot be both, so he is the judge of it. The first one live hid a card's rate
  // rise, with a deadline, because the note had a holiday's last day wrong.
  if (review.verdict === 'wrong') return review.matters === 'yes' ? 'page' : 'held';
  // Time is short: a doubt about its worth, or one nobody could settle, must not cost him the date.
  if (review.matters === 'no') return pressing ? 'page' : 'held';
  if (review.verdict === 'holds' && review.matters === 'yes') return 'tell';
  return pressing ? 'tell' : 'page';
}

/** Why it is not being shown, for `suppressed_reason`. */
export const heldReason = (r: Pick<RedTeamReview, 'verdict' | 'reasoning'>): string => `${HELD_REASON}: ${r.verdict === 'wrong' ? 'wrong' : 'not worth it'}: ${r.reasoning}`.slice(0, 400);

// ── Kept on the note ────────────────────────────────────────────────────────
//
// Beside his answers and never among them: a verdict in `review_*` means the
// note was ruled on, which protects it from being replaced. Only "wrong" goes
// there. Everything else is this entry in `proposed_actions`, as "found again" is.

const CHECK_KIND = 'second_look';

export interface KeptCheck {
  went: Went;
  why: string;
}

export function withCheck(actions: unknown, check: KeptCheck): Array<{ kind: string; label: string; payload: string }> {
  const list = Array.isArray(actions) ? (actions as Array<{ kind: string; label: string; payload: string }>) : [];
  return [...list.filter((a) => a?.kind !== CHECK_KIND), { kind: CHECK_KIND, label: 'The second look', payload: JSON.stringify({ went: check.went, why: check.why.slice(0, 700) }) }];
}

export function readCheck(actions: unknown): KeptCheck | null {
  const entry = Array.isArray(actions) ? (actions as Array<{ kind?: unknown; payload?: unknown }>).find((a) => a?.kind === CHECK_KIND) : null;
  if (typeof entry?.payload !== 'string') return null;
  try {
    const v = JSON.parse(entry.payload) as Partial<KeptCheck>;
    return (v.went === 'tell' || v.went === 'page' || v.went === 'held') && typeof v.why === 'string' ? { went: v.went, why: v.why } : null;
  } catch {
    return null;
  }
}

/** Without the button that was on it. One already carried out stays, for its Undo; so does a page to open. */
export const withoutStep = (actions: unknown): unknown =>
  Array.isArray(actions) ? (actions as Array<{ kind: string; done?: unknown }>).filter((a) => !!a?.done || !((ACT_KINDS as readonly string[]).includes(a?.kind) || (a?.kind?.startsWith('solve:') && a.kind !== 'solve:open'))) : actions;

const TITLE_MAX = 90;
const BODY_MAX = 600;

/** Its better words, or null: too long, or with a figure that was on nothing it read. */
export function betterWords(review: Pick<RedTeamReview, 'verdict' | 'better'>, read: string): { title: string; body: string } | null {
  const b = review.better;
  if (!b || review.verdict !== 'holds' || b.title.length < 3 || b.title.length > TITLE_MAX || b.body.length < 20 || b.body.length > BODY_MAX) return null;
  return madeUp(`${b.title}\n${b.body}`, read).length ? null : b;
}

/** The step it would put in the old one's place, or null: it had none, or the figures in it were on nothing it read. */
export function betterStep(review: Pick<RedTeamReview, 'step'>, read: string): string | null {
  const to = review.step?.instead?.replace(/^next:\s*/i, '');
  return to && to.length >= 5 && !madeUp(to, read).length ? to : null;
}

/** What he said to an earlier note, in a line. */
export function answeredLine(r: { title: string; feedback: string; note: string | null }): string {
  const why = r.note === 'not_my_thing' ? ', fewer like this' : r.note === 'already_knew' ? ', he already knew' : r.note === 'did_it' || r.note === 'did it' ? ', and did it' : '';
  return `${r.feedback === 'useful' ? 'Yes' : 'No'}${why}: "${r.title.slice(0, 110)}"`;
}

/** The think prompt's block: what the second look has held lately. */
export function heldLines(rows: ReadonlyArray<{ title: string; reason: string }>): string[] {
  if (!rows.length) return [];
  return [
    'KNOCKED DOWN BY THE SECOND LOOK, so he never saw them. A sceptic re-reads the sources of every note you write and asks what he would lose without it. Do not write these again, and learn from why:',
    ...rows.map((r) => `  • "${r.title}": ${r.reason.replace(/^second_look: /, '').slice(0, 220)}`),
  ];
}
