// src/lib/daydream/think/notes.server.ts
//
// The reads behind every surface that shows think notes. The mapping and every
// rule about what is shown live in `notes.ts` (pure, tested); this file only
// fetches the rows those rules run over.
//
// Why fetch-then-filter rather than one clever WHERE: the rules (which held-back
// notes still belong on the feed, what the phone may show, the channel read back
// from evidence) are the thing that must not drift between the page, the phone
// and the briefing. Written once in TypeScript they are tested; written again as
// SQL they would be three copies. The think loop writes at most ~30 notes a day,
// so a few hundred newest rows is the whole of any window a reader asks for.

import { and, desc, eq, gte, inArray, notInArray, sql } from 'drizzle-orm';
import { activeNow } from '$lib/brain/ambitions.server';
import { db } from '$lib/db';
import { daydreamThoughts, heartbeatActions, heartbeatPulses } from '$lib/db/schema';
import { localDayStart } from '../budget';
import { DEFAULT_SUBJECT } from '../types';
import { mutedKinds } from '../thought-store';
import { isLeft, readThinking } from '../proposals/proposal';
import { loadNoteContexts } from './context.server';
import { REPLACES_KIND, TOPIC_KINDS, TOPIC_WINDOW_DAYS, replacesEntry, supersededBy, type TopicCandidate } from './topics';
import { questionMs } from '../pace.server';
import { openSlot, questionAt, slotAt, type Channel, type Outcome } from './questions';
import { dayToStored, keptUntil, sweepDue } from './shelf';
import { PLAN_FRESH_DAYS } from './subjects';
import {
  HIDDEN_REASON,
  channelLabel,
  inScope,
  isForPhone,
  isOnFeed,
  livingPlanId,
  outcomeLabel,
  phonePage,
  questionLabel,
  todayNotes,
  toFeedNote,
  toNativeDetail,
  toNativeNote,
  type NativeNoteDetail,
  type FeedNote,
  type NativeNote,
  type NoteScope,
  type ThinkRow,
} from './notes';

const THINK_KIND = sql`${daydreamThoughts.kind} like 'think\\_%'`;

/** Exactly `ThinkRow`'s columns. */
export const ROW_COLUMNS = {
  id: daydreamThoughts.id,
  kind: daydreamThoughts.kind,
  title: daydreamThoughts.title,
  narrative: daydreamThoughts.narrative,
  explanation: daydreamThoughts.explanation,
  evidence: daydreamThoughts.evidence,
  status: daydreamThoughts.status,
  suppressedReason: daydreamThoughts.suppressedReason,
  feedback: daydreamThoughts.feedback,
  createdAt: daydreamThoughts.createdAt,
  deliveredAt: daydreamThoughts.deliveredAt,
  note: daydreamThoughts.note,
  reviewVerdict: daydreamThoughts.reviewVerdict,
  reviewReasoning: daydreamThoughts.reviewReasoning,
  reviewNarrative: daydreamThoughts.reviewNarrative,
  reviewModel: daydreamThoughts.reviewModel,
  proposedActions: daydreamThoughts.proposedActions,
  relevantUntil: daydreamThoughts.relevantUntil,
  feedbackNote: daydreamThoughts.feedbackNote,
  ambitionId: daydreamThoughts.ambitionId,
};

/** The newest think rows for the owner, before any reader's rules. */
async function loadThinkRows(opts: { since?: Date; limit: number }): Promise<ThinkRow[]> {
  const where = [THINK_KIND, eq(daydreamThoughts.subject, DEFAULT_SUBJECT)];
  if (opts.since) where.push(gte(daydreamThoughts.createdAt, opts.since));
  return db
    .select(ROW_COLUMNS)
    .from(daydreamThoughts)
    .where(and(...where))
    .orderBy(desc(daydreamThoughts.createdAt))
    .limit(opts.limit);
}

/** The phone's Today card: the newest two from the last 48 hours. */
export async function loadTodayNotes(now = new Date()): Promise<NativeNote[]> {
  const [rows, muted] = await Promise.all([
    // A week, not 48 hours: the living plan can be that old (`todayNotes`).
    loadThinkRows({ since: new Date(now.getTime() - PLAN_FRESH_DAYS * 86_400_000), limit: 200 }),
    mutedKinds(),
  ]);
  return todayNotes(rows, muted, now).map(toNativeNote);
}

/** The phone's scoped list (`/api/native/daydream`). Newest first. */
export async function loadNativeNotes(opts: { scope: NoteScope; limit: number }): Promise<NativeNote[]> {
  const [rows, muted] = await Promise.all([loadThinkRows({ limit: 300 }), mutedKinds()]);
  const out: NativeNote[] = [];
  for (const row of rows) {
    if (!isForPhone(row, muted) || isLeft(readThinking(row.proposedActions))) continue;
    const note = toNativeNote(row);
    if (!inScope(note, opts.scope)) continue;
    out.push(note);
    if (out.length >= opts.limit) break;
  }
  return out;
}

/** The web feed. Newest first; the page groups by day. */
export async function loadFeedNotes(opts: { days?: number; now?: Date } = {}): Promise<FeedNote[]> {
  const now = opts.now ?? new Date();
  const since = new Date(now.getTime() - (opts.days ?? 30) * 86_400_000);
  const [rows, muted] = await Promise.all([loadThinkRows({ since, limit: 400 }), mutedKinds()]);
  const shown = rows.filter(isOnFeed);
  const ctx = await loadNoteContexts(shown);
  const planId = livingPlanId(shown, now);
  return shown.map((r) => ({ ...toFeedNote(r, muted, ctx.get(r.id), now), living: r.id === planId }));
}

/** The phone's Daydream page: its notes with stage, next step and sources,
 *  and the pipeline counted over EVERY note the phone may show — not just the
 *  page it was sent — so "3 to decide" is the truth, not the page's share.
 *  Every note waiting for his call is on that page, however old
 *  (`phonePage`), so the count and the list agree.
 *  `stale` counts the notes past their date the same way.
 *  `staleOnly` sends just those notes, for the phone's "past their date" list. */
export async function loadNativeDetail(opts: { limit: number; staleOnly?: boolean; now?: Date }): Promise<{
  notes: NativeNoteDetail[];
  pipeline: Record<'decide' | 'motion' | 'done', number>;
  stale: number;
}> {
  const now = opts.now ?? new Date();
  const [rows, muted] = await Promise.all([loadThinkRows({ limit: 300 }), mutedKinds()]);
  const shown = rows.filter((r) => isForPhone(r, muted));
  const ctx = await loadNoteContexts(shown);
  const planId = livingPlanId(shown, now);
  const all = shown.map((r) => ({ ...toNativeDetail(r, ctx.get(r.id), now), living: r.id === planId }));
  const pipeline = { decide: 0, motion: 0, done: 0 };
  for (const n of all) pipeline[n.bucket]++;
  const past = all.filter((n) => n.stale);
  return { notes: opts.staleOnly ? past.slice(0, opts.limit) : phonePage(all, opts.limit), pipeline, stale: past.length };
}

/** One note by id, for `?note=` when it sits outside the loaded window. */
export async function loadFeedNote(id: string): Promise<FeedNote | null> {
  const [row] = await db
    .select(ROW_COLUMNS)
    .from(daydreamThoughts)
    .where(and(eq(daydreamThoughts.id, id), THINK_KIND))
    .limit(1);
  if (!row) return null;
  const [muted, ctx] = await Promise.all([mutedKinds(), loadNoteContexts([row])]);
  return toFeedNote(row, muted, ctx.get(row.id));
}

/** Think rows by dedupe key — the keys `persistCandidates` reports as newly
 *  created. Read AFTER the cycle, so each row carries the status it ended on. */
export async function loadThinkRowsByKeys(keys: readonly string[]): Promise<ThinkRow[]> {
  if (keys.length === 0) return [];
  return db
    .select(ROW_COLUMNS)
    .from(daydreamThoughts)
    .where(and(THINK_KIND, inArray(daydreamThoughts.dedupeKey, [...keys])));
}

/** The kind of a think note, or null when the id is not one. The native
 *  feedback endpoint's 404. */
export async function thinkNoteKind(id: string): Promise<string | null> {
  const [row] = await db
    .select({ kind: daydreamThoughts.kind })
    .from(daydreamThoughts)
    .where(and(eq(daydreamThoughts.id, id), THINK_KIND))
    .limit(1);
  return row?.kind ?? null;
}

/**
 * Think notes that INTERRUPTED him today — raised on the phone-shaped channel.
 * The daily cap in `run.ts` spends against this, and the feed's engine strip
 * reports it, so the two can never disagree about what "today" held.
 */
export async function countRaisedToday(now = new Date()): Promise<number> {
  const [row] = await db
    .select({ n: sql<number>`count(*)::int` })
    .from(daydreamThoughts)
    .where(and(THINK_KIND, eq(daydreamThoughts.channel, 'push'), gte(daydreamThoughts.deliveredAt, localDayStart(now))));
  return row?.n ?? 0;
}

// ── The engine strip ───────────────────────────────────────────────────────

export interface EngineStrip {
  /** The last cycle that actually ran (not a skip). */
  last: {
    at: string;
    channel: string | null;
    outcome: string | null;
    /** `Health · A connection` — the question in the reader's words. */
    question: string | null;
    summary: string;
    ok: boolean;
  } | null;
  /** Cycles that ran today, local day. */
  cyclesToday: number;
  raisedToday: number;
  /** The question the next cycle will ask. The rotation is clock-derived, so
   *  this is knowable now: the slot a cycle one cadence after the last lands in. */
  next: { channel: Channel; outcome: Outcome; question: string };
}

/** The heartbeat action the think loop runs as. */
export const THINK_ACTION = 'daydream-think';
/** Pulse outcomes of a think that ran (asked its question), as opposed to one skipped. */
export const THINK_RAN_OUTCOMES = ['ok', 'error'] as const;

/** When the think loop last asked a question, or null. */
export async function lastThinkAt(): Promise<Date | null> {
  const [row] = await db
    .select({ ts: heartbeatPulses.ts })
    .from(heartbeatPulses)
    .innerJoin(heartbeatActions, eq(heartbeatActions.id, heartbeatPulses.actionId))
    .where(and(eq(heartbeatActions.name, THINK_ACTION), inArray(heartbeatPulses.outcome, [...THINK_RAN_OUTCOMES])))
    .orderBy(desc(heartbeatPulses.ts))
    .limit(1);
  return row?.ts ?? null;
}

export async function loadEngineStrip(now = new Date()): Promise<EngineStrip> {
  const ran = inArray(heartbeatPulses.outcome, [...THINK_RAN_OUTCOMES]);
  const [lastRows, cycleRows, raisedToday] = await Promise.all([
    db
      .select({
        ts: heartbeatPulses.ts,
        outcome: heartbeatPulses.outcome,
        summary: heartbeatPulses.summary,
        details: heartbeatPulses.details,
      })
      .from(heartbeatPulses)
      .innerJoin(heartbeatActions, eq(heartbeatActions.id, heartbeatPulses.actionId))
      .where(and(eq(heartbeatActions.name, THINK_ACTION), ran))
      .orderBy(desc(heartbeatPulses.ts))
      .limit(1),
    db
      .select({ n: sql<number>`count(*)::int` })
      .from(heartbeatPulses)
      .innerJoin(heartbeatActions, eq(heartbeatActions.id, heartbeatPulses.actionId))
      .where(and(eq(heartbeatActions.name, THINK_ACTION), ran, gte(heartbeatPulses.ts, localDayStart(now)))),
    countRaisedToday(now),
  ]);
  const p = lastRows[0];
  const details = (p?.details ?? {}) as { channel?: unknown; outcome?: unknown };
  const lastChannel = typeof details.channel === 'string' ? details.channel : null;
  const lastOutcome = typeof details.outcome === 'string' ? details.outcome : null;
  // One question a slot: the next is this slot's, or the one after if this one's is done.
  const slotMs = await questionMs();
  const nextAt = Math.max(now.getTime(), p ? (slotAt(p.ts, slotMs) + 1) * slotMs : 0);
  const next = questionAt(new Date(nextAt), slotMs);
  // With an ambition on, only one slot in five asks the question of the clock.
  const theirs = !openSlot(next.slot) && (await activeNow()).length > 0;
  return {
    last: p
      ? {
          at: p.ts.toISOString(),
          channel: lastChannel,
          outcome: lastOutcome,
          question: questionLabel(lastChannel, lastOutcome),
          summary: p.summary,
          ok: p.outcome === 'ok',
        }
      : null,
    cyclesToday: cycleRows[0]?.n ?? 0,
    raisedToday,
    next: { channel: next.channel, outcome: next.outcome, question: theirs ? 'One of your ambitions' : (questionLabel(next.channel, next.outcome) ?? '') },
  };
}

/**
 * A new research note replaces older, unanswered notes on the same subject
 * (`topics.ts`). The older rows are archived with the reason, never deleted;
 * the new one records what it replaced so the card can say so. Returns how
 * many were replaced. Soft: a failure here must not cost the cycle.
 */
export async function supersedeOnTopic(createdKeys: readonly string[], now = new Date()): Promise<number> {
  if (createdKeys.length === 0) return 0;
  const fresh = (await loadThinkRowsByKeys(createdKeys)).filter((r) => (TOPIC_KINDS as readonly string[]).includes(r.kind));
  if (fresh.length === 0) return 0;
  const since = new Date(now.getTime() - TOPIC_WINDOW_DAYS * 86_400_000);
  const rows = await db
    .select({
      id: daydreamThoughts.id,
      kind: daydreamThoughts.kind,
      title: daydreamThoughts.title,
      createdAt: daydreamThoughts.createdAt,
      feedback: daydreamThoughts.feedback,
      reviewVerdict: daydreamThoughts.reviewVerdict,
      note: daydreamThoughts.note,
      proposedActions: daydreamThoughts.proposedActions,
      status: daydreamThoughts.status,
      // A check he commissioned is an answer too.
      checked: sql<boolean>`exists (select 1 from daydream_commissions c where c.thought_id = daydream_thoughts.id)`,
    })
    .from(daydreamThoughts)
    .where(
      and(
        inArray(daydreamThoughts.kind, [...TOPIC_KINDS]),
        eq(daydreamThoughts.subject, DEFAULT_SUBJECT),
        gte(daydreamThoughts.createdAt, since),
        inArray(daydreamThoughts.status, ['new', 'delivered', 'seen', 'suppressed']),
      ),
    );
  const older: TopicCandidate[] = rows.map((r) => ({
    id: r.id,
    kind: r.kind,
    title: r.title,
    createdAt: r.createdAt,
    answered:
      !!r.feedback || !!r.reviewVerdict || !!r.note || r.checked === true || !!readThinking(r.proposedActions) ||
      (Array.isArray(r.proposedActions) && (r.proposedActions as Array<{ done?: unknown }>).some((a) => !!a?.done)),
  }));
  let replaced = 0;
  for (const f of fresh) {
    const gone = supersededBy({ id: f.id, kind: f.kind, title: f.title, createdAt: f.createdAt }, older);
    if (gone.length === 0) continue;
    await db.transaction(async (tx) => {
      await tx
        .update(daydreamThoughts)
        .set({ status: 'archived', suppressedReason: `superseded: ${f.id}`, updatedAt: now })
        .where(inArray(daydreamThoughts.id, gone.map((g) => g.id)));
      const actions = Array.isArray(f.proposedActions) ? (f.proposedActions as unknown[]) : [];
      await tx
        .update(daydreamThoughts)
        .set({ proposedActions: [...actions.filter((a) => (a as { kind?: unknown })?.kind !== REPLACES_KIND), replacesEntry(gone, now)] as Array<{ kind: string; label: string; payload: string }>, updatedAt: now })
        .where(eq(daydreamThoughts.id, f.id));
    });
    // Each older note is replaced once, by the first new note that claims it.
    for (const g of gone) g.answered = true;
    replaced += gone.length;
  }
  return replaced;
}

// ── Past its date (`shelf.ts`) ─────────────────────────────────────────────

/** Statuses a note may be filed from. Anything else is already filed away or
 *  was put off by him, and filing must not overwrite that. */
const FILEABLE_STATUSES = ['new', 'delivered', 'seen', 'suppressed'];
export const FILED_STALE_REASON = 'past its date: filed by owner';
/** The sweep's own reason, so its filings can be counted, and put back with
 *  one UPDATE, apart from his. */
export const SWEPT_STALE_REASON = 'past its date: filed automatically';

/** Set `expired` on the given notes, from a fileable status only. */
async function expireNotes(ids: readonly string[], reason: string, now: Date): Promise<number> {
  if (ids.length === 0) return 0;
  const done = await db
    .update(daydreamThoughts)
    .set({ status: 'expired', suppressedReason: reason, updatedAt: now })
    .where(and(inArray(daydreamThoughts.id, [...ids]), inArray(daydreamThoughts.status, FILEABLE_STATUSES)))
    .returning({ id: daydreamThoughts.id });
  return done.length;
}

/**
 * Every note flagged past its date right now, whatever its age. The web Inbox
 * stops at 30 days and the phone does not, so filing by the Inbox's window
 * left the phone's older ones impossible to file.
 */
async function loadFlagged(now: Date): Promise<FeedNote[]> {
  const shown = (await loadThinkRows({ limit: 400 })).filter(isOnFeed);
  const ctx = await loadNoteContexts(shown);
  return shown.map((r) => toFeedNote(r, new Set(), ctx.get(r.id), now)).filter((n) => n.stale);
}

/**
 * File notes the feed flags as past their date: `expired`, which every reader
 * already keeps off the feed and the think loop treats as protected. Not a
 * verdict — it says nothing about whether the kind was any good, so the
 * learned weights do not move. Only ids the feed flags RIGHT NOW are filed;
 * a stale page cannot file a note that has since been answered.
 */
export async function fileStale(ids: readonly string[] | 'all', now = new Date()): Promise<number> {
  const flagged = (await loadFlagged(now)).filter((n) => ids === 'all' || ids.includes(n.id)).map((n) => n.id);
  return expireNotes(flagged, FILED_STALE_REASON, now);
}

/**
 * The sweep: file every note that has carried the flag, unanswered, for more
 * than `SWEEP_GRACE_DAYS`. It keeps to the Inbox's 30 days, so it can only
 * file what he was shown flagged there; anything older waits for his own tap. Returns the
 * filed titles for the pulse.
 */
export async function sweepStale(now = new Date()): Promise<{ filed: number; flagged: number; titles: string[] }> {
  const flagged = (await loadFeedNotes({ now })).filter((n) => n.stale);
  const due = flagged.filter((n) => sweepDue(n.stale, now));
  const filed = await expireNotes(due.map((n) => n.id), SWEPT_STALE_REASON, now);
  return { filed, flagged: flagged.length, titles: due.map((n) => n.title) };
}

/**
 * "Hide": take any note off every list, whatever became of it — a plan done
 * for him has no answer left to give, and still had no way off the page. Not a
 * verdict: his rating stays as it was and the kind's weight does not move.
 * `archived`, which every reader already leaves out. Hiding a note that is
 * already off the lists changes nothing; false only when there is no such note.
 */
export async function hideNote(id: string, now = new Date()): Promise<boolean> {
  if (!(await thinkNoteKind(id))) return false;
  await db
    .update(daydreamThoughts)
    .set({ status: 'archived', suppressedReason: HIDDEN_REASON, updatedAt: now })
    .where(and(eq(daydreamThoughts.id, id), THINK_KIND, notInArray(daydreamThoughts.status, ['archived', 'expired'])));
  return true;
}

/** "Still relevant": keep it off the flag for another fortnight. Returns the
 *  day it is now kept to, or null when the id is not a think note. */
export async function keepCurrent(id: string, now = new Date()): Promise<string | null> {
  const day = keptUntil(now);
  const done = await db
    .update(daydreamThoughts)
    .set({ relevantUntil: dayToStored(day), updatedAt: now })
    .where(and(eq(daydreamThoughts.id, id), THINK_KIND))
    .returning({ id: daydreamThoughts.id });
  return done.length ? day : null;
}
