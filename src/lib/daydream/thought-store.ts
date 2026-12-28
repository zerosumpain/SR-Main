// src/lib/daydream/thought-store.ts
//
// Giving a candidate an identity that survives recomputation.
//
// The detectors are pure functions over a snapshot, so they re-derive the same
// findings on every tick. Without a durable identity there is nothing to
// dismiss, nothing to snooze, and no yesterday to compare against — which is
// the same problem `intel_insights` was built to solve, and this follows its
// shape closely enough that the two should stay recognisable as siblings.
//
// `dedupeKey` IS the identity, and each detector owns its own because the right
// key genuinely differs by kind: asking twice about the same place is annoying,
// while a free-window suggestion should recur on a new day.

import { and, eq, gte, inArray, isNotNull, or, sql } from 'drizzle-orm';
import { db } from '$lib/db';
import { daydreamThoughts } from '$lib/db/schema';
import { getSetting } from '$lib/server/models/settings';
import { DEFAULT_SUBJECT, SETTINGS_MUTED_KINDS_KEY, errMsg } from './types';
import { echoOf, loadRefutedClaims, loadLiveClaims, liveEchoOf, type RefutedClaim, type LiveClaim } from './refutations';
import { familyOf } from './thought-groups';
import { VOTE_DAYS, turnedDown, type FeedbackRow, type FeedbackSource, type VoteCount } from './scoring';
import { WORTH_EVIDENCE_KIND } from './joined/shape';
import type { Candidate } from './snapshot-types';
import { HELD_REASON } from './second-look';

/**
 * Statuses a re-run must not touch.
 *
 * A dismissal is a judgement the owner made about a specific finding; silently
 * refreshing its text and score would turn "I decided this doesn't matter" into
 * "I decided this other thing doesn't matter". Snoozes are the same decision
 * with a timer, and an actioned thought is finished business.
 */
/**
 * `archived` belongs here for exactly the same reason, and its absence was a
 * real bug for as long as it lasted: filing a card away with OK is a judgement
 * about that specific finding, and `persistCandidates` runs every ten minutes.
 * Left unprotected, the detect tick re-derives the same candidate, finds the
 * row by `dedupeKey`, and rewrites it back to `new` or `suppressed` — so the
 * button would have looked like it worked and then quietly undone itself
 * before the page was next opened. Any new "the owner has ruled on this"
 * status must be added here in the same commit that introduces it, and
 * `archive.test.ts` asserts that without needing a database.
 */
export const PROTECTED_STATUSES = ['dismissed', 'snoozed', 'actioned', 'archived', 'expired'] as const;

export interface PersistResult {
  created: number;
  updated: number;
  /** Left alone because the owner already ruled on them. */
  protectedSkipped: number;
  /** Written but marked suppressed, with a reason. */
  suppressed: number;
  /** Dropped before writing because the kind is muted outright. */
  muted: number;
  /** Written but silenced because a reviewer has already refuted a claim built
   *  on the same rows. Counted apart from `suppressed` because it is the one
   *  number that says whether the ruling memory is doing any work. */
  alreadyRefuted: number;
  /** Dedupe keys inserted (not updated) this run — what lets a caller act
   *  exactly once per NEW thought instead of once per tick. */
  createdKeys: string[];
  /** Candidates that were the same claim as a LIVE row and were folded into it. */
  merged: number;
}

export const EMPTY_PERSIST: PersistResult = {
  merged: 0,
  created: 0,
  updated: 0,
  protectedSkipped: 0,
  suppressed: 0,
  muted: 0,
  alreadyRefuted: 0,
  createdKeys: [],
};

/** Kinds the owner has silenced with `never this kind`. An absolute mute:
 *  no statistics, no decay, no gradual return. */
export async function mutedKinds(): Promise<Set<string>> {
  const raw = await getSetting<string[]>(SETTINGS_MUTED_KINDS_KEY);
  return new Set(Array.isArray(raw) ? raw : []);
}

/** Lift a `never this kind` mute. An absolute mute has to be reversible, or a
 *  mis-tap is permanent and the only recourse is editing app_settings by hand. */
export async function unmuteKind(kind: string): Promise<void> {
  const { setSetting } = await import('$lib/server/models/settings');
  const current = await mutedKinds();
  current.delete(kind);
  await setSetting(SETTINGS_MUTED_KINDS_KEY, [...current]);
}

/** What he has said about past notes, for the profile the model reads. */
export async function loadFeedback(sinceDays = 180): Promise<FeedbackRow[]> {
  const since = new Date(Date.now() - sinceDays * 86_400_000);
  const rows = await db
    .select({ kind: daydreamThoughts.kind, feedback: daydreamThoughts.feedback, feedbackAt: daydreamThoughts.feedbackAt, feedbackSource: daydreamThoughts.feedbackSource, feedbackNote: daydreamThoughts.feedbackNote })
    .from(daydreamThoughts)
    .where(and(isNotNull(daydreamThoughts.feedback), gte(daydreamThoughts.feedbackAt, since)));
  return rows as FeedbackRow[];
}

const isJoin = (evidence: Candidate['evidence']): boolean => evidence.some((e) => e.kind === WORTH_EVIDENCE_KIND);

/** Yes, and "fewer like this", to earlier notes, by kind. Joins are left out: what he says about one moves the bar for its stake (`joined.server.ts`). */
export async function loadKindVotes(now: Date): Promise<Map<string, VoteCount>> {
  const rows = await db
    .select({
      kind: daydreamThoughts.kind,
      yes: sql<number>`count(*) filter (where ${daydreamThoughts.feedback} = 'useful')::int`,
      // `countsAgainst` (`reasons.ts`), in SQL.
      no: sql<number>`count(*) filter (where ${daydreamThoughts.feedback} = 'never_kind' or (${daydreamThoughts.feedback} = 'not_useful' and ${daydreamThoughts.feedbackNote} = 'not_my_thing'))::int`,
    })
    .from(daydreamThoughts)
    .where(and(
      isNotNull(daydreamThoughts.feedback),
      gte(daydreamThoughts.createdAt, new Date(now.getTime() - VOTE_DAYS * 86_400_000)),
      sql`not ${daydreamThoughts.evidence} @> ${JSON.stringify([{ kind: WORTH_EVIDENCE_KIND }])}::jsonb`,
    ))
    .groupBy(daydreamThoughts.kind);
  return new Map(rows.map((r) => [r.kind, { yes: Number(r.yes), no: Number(r.no) }]));
}

/**
 * Write this tick's candidates to the ledger.
 *
 * Everything lands, including what will never be delivered — a ledger that only
 * records what got through cannot answer the one question worth asking of this
 * feature. A note of a kind he keeps turning down is written with `status:
 * 'suppressed'` and the reason: it is on the page, and does not reach his phone.
 *
 * Delivery itself is merge 4. Nothing here notifies anyone.
 */
export async function persistCandidates(
  candidates: Candidate[],
  opts: {
    runId: string;
    now?: Date;
    subject?: string;
    /** Dedupe keys the think loop's subject rule already judged NEW — a
     *  revision with a figure the earlier note lacked (`think/subjects.ts`).
     *  The live-echo guard would fold one back into the very note it revises:
     *  same subject, same reads, a similar title. Every other guard applies. */
    revisions?: ReadonlySet<string>;
  },
): Promise<PersistResult> {
  const now = opts.now ?? new Date();
  const result: PersistResult = { ...EMPTY_PERSIST, createdKeys: [] };
  if (candidates.length === 0) return result;

  const muted = await mutedKinds();
  const kindVotes = await loadKindVotes(now);
  // The rows a reviewer has already ruled against. Loaded once per call and
  // soft: a guard that cannot read its own table must not cost the tick, which
  // is the same contract the ruling cards keep in the ponder pack.
  let refuted: RefutedClaim[] = [];
  try {
    refuted = await loadRefutedClaims();
  } catch (err) {
    console.warn(`[daydream] could not read the refutations: ${errMsg(err)}`);
  }
  // And the rows still LIVE. A candidate that is the same claim as one of
  // these is folded into it rather than inserted beside it — the second
  // "clear window before school" card. Soft, for the same reason.
  let live: LiveClaim[] = [];
  try {
    live = await loadLiveClaims();
  } catch (err) {
    console.warn(`[daydream] could not read the live claims: ${errMsg(err)}`);
  }
  const familyId = (kind: string) => familyOf(kind).id;

  const keys = candidates.map((c) => c.dedupeKey);
  const existing = keys.length
    ? await db
        .select({
          id: daydreamThoughts.id,
          dedupeKey: daydreamThoughts.dedupeKey,
          status: daydreamThoughts.status,
          reviewVerdict: daydreamThoughts.reviewVerdict,
          suppressedReason: daydreamThoughts.suppressedReason,
          thinking: sql<boolean>`${daydreamThoughts.proposedActions} @> '[{"kind":"thinking"}]'::jsonb`,
        })
        .from(daydreamThoughts)
        .where(inArray(daydreamThoughts.dedupeKey, keys))
    : [];
  const byKey = new Map(existing.map((r) => [r.dedupeKey, r]));

  for (const candidate of candidates) {
    if (muted.has(candidate.kind)) {
      result.muted++;
      continue;
    }

    const score = Math.min(1, Math.max(0, candidate.rawScore));
    const components = candidate.components;

    const found = byKey.get(candidate.dedupeKey);
    const votes = kindVotes.get(candidate.kind);
    // A join has passed the bar for its own stake already.
    const heldBack = !isJoin(candidate.evidence) && turnedDown(votes);
    const rejectedByReview =
      found?.reviewVerdict === 'refuted' || found?.reviewVerdict === 'uncertain';
    // Knocked down before he saw it (`second-look.ts`): saying it again does not bring it back.
    // Nor does it write over one that is being, or has been, thought through (`proposals/proposal.ts`).
    if (found?.thinking || found?.suppressedReason?.startsWith(`${HELD_REASON}:`)) {
      result.protectedSkipped++;
      continue;
    }
    // The same claim under a new name.
    //
    // Checked before his votes and after the mute, which is the ordering
    // that matters: a mute is the owner's and outranks everything, while his
    // votes are about the kind and this is a verdict on the claim itself. A candidate whose rows have already been ruled on
    // never reaches `new`, so it never reaches the reviewer for a second xhigh
    // pass and never reaches WhatsApp — however it is worded.
    //
    // A row carrying a verdict of its own has been judged directly and keeps
    // that judgement, `verified` included; the echo test is for the rest.
    const echo = found?.reviewVerdict ? null : echoOf(candidate, refuted);
    const status = rejectedByReview || echo
      ? 'suppressed'
      : found?.reviewVerdict === 'verified'
        ? 'new'
        : heldBack
          ? 'suppressed'
          : 'new';
    const suppressedReason = rejectedByReview
      ? found.reviewVerdict === 'refuted'
        ? 'refuted_by_review'
        : 'uncertain_after_review'
      : echo
        ? `already_refuted (${echo.title.slice(0, 80)})`
        : heldBack && found?.reviewVerdict !== 'verified'
          // The words older rows carry, which every reader of the feed knows (`FEED_HELD_REASONS`).
          ? `below_threshold (${votes!.yes} yes, ${votes!.no} no)`
          : null;
    if (status === 'suppressed') result.suppressed++;
    if (echo) result.alreadyRefuted++;

    if (found) {
      if ((PROTECTED_STATUSES as readonly string[]).includes(found.status)) {
        result.protectedSkipped++;
        continue;
      }
      await db
        .update(daydreamThoughts)
        .set({
          title: candidate.title,
          explanation: candidate.explanation,
          score,
          components,
          evidence: candidate.evidence,
          placeId: candidate.placeId ?? null,
          // A step already carried out ("Do it for me") keeps its record —
          // Undo finds the diary entry through it.
          proposedActions: sql`case when jsonb_path_exists(${daydreamThoughts.proposedActions}, '$[*] ? (exists(@.done))')
            then ${daydreamThoughts.proposedActions} else ${JSON.stringify(candidate.proposedActions)}::jsonb end`,
          status,
          suppressedReason,
          runId: opts.runId,
          // How many ticks have re-proposed this exact thing. The row is still
          // one standing proposal rather than 144 a day, but the count survives
          // — which is what lets the triage deck lead with the things that keep
          // almost being said instead of whatever happened to be newest.
          recurrenceCount: sql`${daydreamThoughts.recurrenceCount} + 1`,
          updatedAt: now,
        })
        .where(eq(daydreamThoughts.id, found.id));
      result.updated++;
    } else {
      // The same claim, already live under another key: fold in, do not add.
      // The existing row keeps its text — a verdict, a ruling memory and a
      // note attach to THAT sentence — and records the re-proposal.
      const twin = opts.revisions?.has(candidate.dedupeKey) ? null : liveEchoOf(candidate, live, familyId, now);
      if (twin) {
        await db
          .update(daydreamThoughts)
          .set({
            recurrenceCount: sql`${daydreamThoughts.recurrenceCount} + 1`,
            score: sql`greatest(${daydreamThoughts.score}, ${score})`,
            updatedAt: now,
          })
          .where(eq(daydreamThoughts.id, twin.id));
        result.merged++;
        continue;
      }
      await db
        .insert(daydreamThoughts)
        .values({
          // Who it is about. Omitted by every caller that predates the column,
          // which is right: all of them write the owner's thoughts.
          subject: opts.subject ?? DEFAULT_SUBJECT,
          kind: candidate.kind,
          title: candidate.title,
          explanation: candidate.explanation,
          score,
          components,
          evidence: candidate.evidence,
          placeId: candidate.placeId ?? null,
          dedupeKey: candidate.dedupeKey,
          status,
          suppressedReason,
          proposedActions: candidate.proposedActions,
          runId: opts.runId,
          createdAt: now,
          updatedAt: now,
        })
        // Two ticks racing on the same key must not blow up the run; the
        // engine fires actions without a lock.
        .onConflictDoNothing({ target: daydreamThoughts.dedupeKey });
      result.created++;
      result.createdKeys.push(candidate.dedupeKey);
    }
  }

  return result;
}

/** Record a verdict. `never_kind` also writes the absolute mute — the escape
 *  hatch has to be one tap, and one tap has to be final. */
export async function recordFeedback(
  thoughtId: string,
  verdict: 'useful' | 'not_useful' | 'never_kind',
  note?: string,
  source: FeedbackSource = 'explicit',
): Promise<{ kind: string; muted: boolean }> {
  const now = new Date();
  const [row] = await db
    .update(daydreamThoughts)
    .set({
      feedback: verdict,
      feedbackSource: source,
      feedbackNote: note?.slice(0, 500) ?? null,
      feedbackAt: now,
      status: verdict === 'useful' ? 'actioned' : 'dismissed',
      updatedAt: now,
    })
    .where(eq(daydreamThoughts.id, thoughtId))
    .returning({ kind: daydreamThoughts.kind });

  if (!row) throw new Error(`no such thought: ${thoughtId}`);

  if (verdict === 'never_kind') {
    const { setSetting } = await import('$lib/server/models/settings');
    const current = await mutedKinds();
    current.add(row.kind);
    await setSetting(SETTINGS_MUTED_KINDS_KEY, [...current]);
    return { kind: row.kind, muted: true };
  }

  return { kind: row.kind, muted: false };
}

