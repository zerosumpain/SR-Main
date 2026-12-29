// src/lib/daydream/think/lead.ts
//
// Which waiting note to put in front of him first. PURE.
//
// Newest first was the wrong order for a list where nine in ten notes go
// unanswered: the best one of the week sat under six ordinary ones of the
// morning. This order is what the loop already knows about each note, plus the
// one thing only his answers can say: how often he keeps a note of that kind.
// The home desk and the Inbox both rank with it, so the note on the desk is
// the note at the top of the Inbox.

import { waitingReason, WAITING_LABEL, type WaitingReason } from './relevance';
import type { FeedNote } from './notes';
import { isLeft } from '../proposals/proposal';

export type RankedInput = Pick<
  FeedNote,
  'id' | 'outcome' | 'verdict' | 'stage' | 'bucket' | 'commission' | 'stale' | 'raised' | 'solution' | 'act' | 'next' | 'living' | 'createdAt'
> & { thinking?: { state: string } | null };

/** Why a feed note waits on him beyond "you have not answered it", or null. */
export function feedWaiting(n: Pick<FeedNote, 'stage' | 'bucket' | 'commission'>): WaitingReason | null {
  return waitingReason({ stage: n.stage, bucket: n.bucket, commissionState: n.commission?.state ?? null });
}

export interface KindRecord {
  answered: number;
  kept: number;
}

/** What he did with each kind of note, over the notes given. */
export function kindRecords(notes: readonly Pick<FeedNote, 'outcome' | 'verdict'>[]): Map<string, KindRecord> {
  const out = new Map<string, KindRecord>();
  for (const n of notes) {
    if (!n.verdict) continue;
    const r = out.get(n.outcome) ?? { answered: 0, kept: 0 };
    r.answered++;
    if (n.verdict === 'useful') r.kept++;
    out.set(n.outcome, r);
  }
  return out;
}

/** The share he keeps, pulled towards a half until there are enough answers to mean it. */
const keepRate = (r: KindRecord | undefined): number => ((r?.kept ?? 0) + 1) / ((r?.answered ?? 0) + 2);

const DAY = 86_400_000;

function score(n: RankedInput, records: ReadonlyMap<string, KindRecord>, now: Date): number {
  const waits = feedWaiting(n);
  // He has answered it and only a draft is left over: that waits, but it must
  // not lead the page every day until he presses Discard.
  const leftover = n.verdict && waits === 'draft_waiting';
  const age = Math.max(0, now.getTime() - Date.parse(n.createdAt)) / DAY;
  return (
    (waits && !leftover ? 4 : 0) + // work he started and has to finish
    (n.thinking?.state === 'ready' ? 3 : 0) + // worked out, and waiting only for his say
    keepRate(records.get(n.outcome)) * 2 +
    (n.raised ? 1 : 0) +
    (n.solution?.state === 'ready' ? 1 : n.act?.status === 'ready' ? 0.75 : n.next ? 0.25 : 0) +
    (n.living ? 0.5 : 0) -
    (isLeft(n.thinking) ? 3 : 0) - // gone into, and not worth his time: under everything else that waits
    Math.min(3, age * 0.25) -
    (leftover ? 4 : 0) -
    (n.stale ? 5 : 0)
  );
}

/** The notes still waiting for an answer, best first. Notes past their date come last. */
export function rankWaiting<N extends RankedInput>(notes: readonly N[], now: Date): N[] {
  const records = kindRecords(notes);
  return notes
    .filter((n) => n.bucket === 'decide')
    .map((note) => ({ note, s: score(note, records, now) }))
    .sort((a, b) => b.s - a.s || b.note.createdAt.localeCompare(a.note.createdAt))
    .map((x) => x.note);
}

/** Why this one is first, in one short line, or null when there is nothing worth saying. */
export function leadReason(n: RankedInput, notes: readonly Pick<FeedNote, 'outcome' | 'verdict'>[]): string | null {
  const waits = feedWaiting(n);
  if (waits) return WAITING_LABEL[waits];
  const r = kindRecords(notes).get(n.outcome);
  if (r && r.answered >= 3 && r.kept / r.answered >= 0.6) return `You kept ${r.kept} of the last ${r.answered} like this`;
  if (n.raised) return 'It messaged you about this';
  return null;
}

/** Where an answered or moving note has got to, in a word or two. Null while it is still his to answer. */
export function noteState(n: Pick<FeedNote, 'verdict' | 'stage' | 'bucket' | 'commission' | 'review'> & { thinking?: { state: string } | null; act: { status: string } | null; solution: { state: string } | null }): string | null {
  if (n.verdict === 'useful') return 'Kept';
  if (n.verdict === 'not_useful') return 'Turned down';
  if (n.verdict === 'never_kind') return 'Kind turned off';
  if (n.review?.by === 'owner') return n.review.verdict === 'wrong' ? 'You said it is wrong' : 'You said it is right';
  if (n.act?.status === 'sent') return 'Sent';
  if (n.act?.status === 'done' || n.solution?.state === 'done') return 'Done';
  if (n.bucket === 'motion' && n.thinking) return n.thinking.state === 'asked' ? 'Next to be thought through' : 'Being thought through';
  if (n.bucket === 'motion') return n.commission ? 'Double-check running' : 'Under way';
  return null;
}
