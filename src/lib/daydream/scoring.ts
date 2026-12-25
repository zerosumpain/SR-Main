// src/lib/daydream/scoring.ts
//
// What his yes and no do to what daydream tells him. PURE: callers pass `now`.
//
// One bar, everywhere. A join has a worth out of 100 and has to reach the bar for
// what is at stake in it (`joined/worth.ts`). A plain note has no worth of its
// own, so it goes to his phone unless he has turned its kind down so often that
// the bar for it is at the top; then it waits on the page instead.
//
// A "no" here is "Fewer like this" and nothing less. Turning one note down says
// nothing about the next (`countsAgainst` in `reasons.ts`).

import { countsAgainst } from './reasons';

export interface VoteCount {
  yes: number;
  no: number;
}

export const BAR = 60;
export const BAR_LOW = 48;
export const BAR_HIGH = 80;
/** How far back a yes or a no counts. */
export const VOTE_DAYS = 120;

/** One turned down outweighs one said yes to, so silence is what a doubtful kind drifts towards. */
export const barFrom = (v: VoteCount = { yes: 0, no: 0 }): number => Math.max(BAR_LOW, Math.min(BAR_HIGH, BAR + 4 * v.no - 3 * v.yes));

/** He has turned this kind down so often that it no longer interrupts him. */
export const turnedDown = (v: VoteCount | undefined): boolean => barFrom(v) >= BAR_HIGH;

// ── What he has said, for the model to read (`think/profile.ts`) ───────────

/** Feedback older than this counts half as much. */
export const FEEDBACK_HALF_LIFE_DAYS = 45;

export type FeedbackVerdict = 'useful' | 'not_useful' | 'never_kind';

/** Where a verdict came from: he said it, sorted it in a batch, or it was inferred from what he did. */
export type FeedbackSource = 'explicit' | 'triage' | 'action';

export const SOURCE_WEIGHTS: Record<FeedbackSource, number> = { explicit: 1, triage: 0.7, action: 0.4 };

/** An unlabelled row is an explicit tap from before the column existed. */
export const sourceWeight = (source: FeedbackSource | null | undefined): number => SOURCE_WEIGHTS[source ?? 'explicit'] ?? SOURCE_WEIGHTS.explicit;

export interface FeedbackRow {
  kind: string;
  feedback: FeedbackVerdict;
  feedbackAt: Date;
  feedbackSource?: FeedbackSource | null;
  feedbackNote?: string | null;
}

/** How much a vote from `at` still counts at `now`. */
export function decayFactor(at: Date, now: Date, halfLifeDays = FEEDBACK_HALF_LIFE_DAYS): number {
  const ageDays = (now.getTime() - at.getTime()) / 86_400_000;
  if (!Number.isFinite(ageDays) || ageDays <= 0) return 1;
  return Math.pow(0.5, ageDays / halfLifeDays);
}

/** Useful and not, each vote discounted by its age and by how directly it was given. */
export function tallyFeedback(rows: readonly FeedbackRow[], now: Date): { useful: number; notUseful: number } {
  let useful = 0;
  let notUseful = 0;
  for (const r of rows) {
    // `never_kind` is a mute, handled where kinds are muted.
    if (r.feedback === 'never_kind') continue;
    // A no to one note is about that note.
    if (r.feedback === 'not_useful' && !countsAgainst({ feedback: r.feedback, note: r.feedbackNote })) continue;
    const w = decayFactor(r.feedbackAt, now) * sourceWeight(r.feedbackSource);
    if (r.feedback === 'useful') useful += w;
    else notUseful += w;
  }
  return { useful, notUseful };
}
