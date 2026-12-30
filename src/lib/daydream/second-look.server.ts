// src/lib/daydream/second-look.server.ts — the runner behind `second-look.ts`.

import { and, desc, eq, gte, inArray, isNotNull, like, ne } from 'drizzle-orm';
import type { Aim } from '$lib/brain/serves';
import { db } from '$lib/db';
import { daydreamThoughts } from '$lib/db/schema';
import type { NoteCheck, Step } from './looks';
import { NEWS_KIND } from './news/article';
import { STORED_VERDICT, VERDICT_LIKELIHOOD, reviewSummary } from './red-team';
import { runRedTeam } from './red-team.server';
import { recordRuling } from './rulings.server';
import { CHECK_TIMEOUT_MS, HELD_REASON, answeredLine, betterStep, betterWords, heldLines, heldReason, wentOf, withCheck, withoutStep } from './second-look';
import { DEFAULT_SUBJECT, errMsg } from './types';
import { wholeEmails } from './whole-email.server';

// Never the news notes: a stranger's article shaped their words, and these lists go into a prompt whose loop has tools.
const mine = and(eq(daydreamThoughts.subject, DEFAULT_SUBJECT), like(daydreamThoughts.kind, 'think\\_%'), ne(daydreamThoughts.kind, NEWS_KIND));

/** What he said to the last ones, newest first. */
export async function loadAnswered(now: Date, limit = 24): Promise<string[]> {
  const rows = await db.select({ title: daydreamThoughts.title, feedback: daydreamThoughts.feedback, note: daydreamThoughts.feedbackNote }).from(daydreamThoughts)
    .where(and(mine, isNotNull(daydreamThoughts.feedback), gte(daydreamThoughts.feedbackAt, new Date(now.getTime() - 120 * 86_400_000))))
    .orderBy(desc(daydreamThoughts.feedbackAt)).limit(limit);
  return rows.map((r) => answeredLine({ ...r, feedback: r.feedback! }));
}

/** The think prompt's block of what was held in the last three weeks. */
export async function loadHeld(now: Date): Promise<string[]> {
  const rows = await db.select({ title: daydreamThoughts.title, reason: daydreamThoughts.suppressedReason }).from(daydreamThoughts)
    .where(and(mine, like(daydreamThoughts.suppressedReason, `${HELD_REASON.replace('_', '\\_')}:%`), gte(daydreamThoughts.createdAt, new Date(now.getTime() - 21 * 86_400_000))))
    .orderBy(desc(daydreamThoughts.createdAt)).limit(10);
  return heldLines(rows.map((r) => ({ title: r.title, reason: r.reason! })));
}

export interface ToCheck {
  id: string;
  kind: string;
  title: string;
  /** Its words, and its step, apart. */
  body: string;
  next: string | null;
  /** The button on it, in words. */
  press: string | null;
  tools: string[];
  /** The cards it cites, as the model read them minutes ago. */
  sources: Array<{ label: string; text: string }>;
  /** Backlog rows behind it, whose emails are opened in full. */
  itemIds: string[];
  /** A date on it is close. */
  pressing: boolean;
}

export interface Checked extends NoteCheck {
  /** New words for it, already stored. */
  words: { title: string; body: string } | null;
  /** The step on it would not do: its button is off, and this is what it says now. */
  step: { next: string | null } | null;
  tokens: { prompt: number; completion: number };
  /** The ambition it said the note moves, null for none. Absent when it was not asked, or did not answer. */
  moves?: string | null;
}

/**
 * Argue with one note, and write down what came of it. Never throws: a check
 * that could not run leaves the note on the page, and says so.
 */
export async function secondLook(n: ToCheck, opts: { now: Date; research: boolean; answered: string[]; noTools?: boolean; onStep?: (s: Step) => void; ambitions?: readonly Aim[] }): Promise<Checked> {
  const base = { id: n.id, title: n.title, words: null, step: null, tokens: { prompt: 0, completion: 0 } };
  try {
    const emails = opts.research ? [] : await wholeEmails(n.itemIds).catch(() => []);
    const run = await runRedTeam({
      note: { kind: n.kind, title: n.title, body: n.body, ownerNote: null, tools: n.tools },
      // The emails first: they are what the cards are a summary of.
      sources: [...emails, ...n.sources],
      // His ambitions are private: never to a check with the web, nor one that read a stranger's page.
      before: { next: n.next, press: n.press, answered: opts.research ? [] : opts.answered, ambitions: opts.research || opts.noTools ? [] : opts.ambitions },
      set: opts.research ? 'research' : 'check',
      noTools: opts.noTools,
      now: opts.now,
      timeoutMs: CHECK_TIMEOUT_MS,
      onStep: opts.onStep,
    });
    if (!run.answered) return { ...base, tokens: run.tokens, went: wentOf(null, n.pressing), verdict: null, matters: null, why: 'The second look gave no usable answer.', doubts: [], opened: emails.length };
    const { review } = run;
    const went = wentOf(review, n.pressing);
    const read = `${n.title}\n${n.body}\n${n.next ?? ''}\n${run.seen}`;
    const words = went === 'held' ? null : betterWords(review, read);
    const step = went !== 'held' && review.step ? { next: betterStep(review, read) ?? n.next } : null;
    const why = reviewSummary(review);
    // Only a wrong one is ruled on: that keeps the claim from coming back, and teaches the next cycle.
    // Not without tools: that check read a stranger's page, and its lesson must not outlive it.
    if (review.verdict === 'wrong' && went === 'held' && !opts.noTools) {
      await recordRuling(db, { thoughtId: n.id, verdict: STORED_VERDICT.wrong, likelihood: VERDICT_LIKELIHOOD.wrong, reasoning: review.reasoning, lesson: review.lesson, reviewer: review.model ?? 'second look', tokens: run.tokens });
    }
    const [row] = await db.select({ actions: daydreamThoughts.proposedActions }).from(daydreamThoughts).where(eq(daydreamThoughts.id, n.id)).limit(1);
    await db.update(daydreamThoughts).set({ proposedActions: withCheck(step ? withoutStep(row?.actions) : row?.actions, { went, why }) }).where(eq(daydreamThoughts.id, n.id));
    if (went === 'held') await db.update(daydreamThoughts).set({ status: 'suppressed', channel: 'silent', suppressedReason: heldReason(review), updatedAt: new Date() }).where(and(eq(daydreamThoughts.id, n.id), inArray(daydreamThoughts.status, ['new', 'suppressed'])));
    return { ...base, words, step, tokens: run.tokens, went, verdict: review.verdict, matters: review.matters, why, doubts: review.challenges, opened: emails.length, ...(run.moves ? { moves: run.moves.moves } : {}) };
  } catch (err) {
    console.error(`[daydream] the second look at ${n.id} failed: ${errMsg(err)}`);
    return { ...base, went: wentOf(null, n.pressing), verdict: null, matters: null, why: 'The second look could not be done.', doubts: [], opened: 0 };
  }
}
