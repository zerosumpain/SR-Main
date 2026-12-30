// src/lib/daydream/think/notes.ts
//
// A think note as its READERS see it — the feed page, the phone's Noticed card
// and Health strip, the briefing. PURE: no database, no model, so the page, the
// native endpoints and the tests all share one mapper.
//
// A note is a `daydream_thoughts` row with kind `think_<outcome>`. What it is
// ABOUT (the channel its question started from) rides in the evidence list as a
// `think-question` reference (`audit.ts`). Notes written before that existed are
// read back through the tools they cited, which name the channel just as well
// for every note that looked at anything specific.
//
// The wire shape (`NativeNote`) is FIXED: the iPhone app was built against it.

import { readCheck, type KeptCheck } from '../second-look';
import { isLeft, readThinking, type Thinking } from '../proposals/proposal';
import { solutionView, type SolutionView } from '../act/solution';
import { QUESTION_EVIDENCE_KIND } from './audit';
import { noteAct, type NoteAct } from '../act/plan';
import { followStage, noteFollow, type NoteFollow } from '../act/follow';
import { readReplaces } from './topics';
import { PLAN_FRESH_DAYS, readSeenAgain, subjectOf } from './subjects';
import { reasonOf, type Reason } from '../reasons';
import { stalenessOf, type Staleness, localDayOf } from './shelf';
import { describeSources, noteStage, sourceText, splitNarrative, type Bucket, type SourceLine, type Stage } from './explain';
import { CHANNELS, type Channel, type Outcome } from './questions';
import { NEWS_CHANNEL, NEWS_LABEL, articleOf, withoutArticleLine } from '../news/article';

export const THINK_KIND_PREFIX = 'think_';

/** Notes a day that may interrupt him. Two a cycle over twenty-one waking
 *  cycles is forty-two WhatsApps; ponder's cap was four and that was the
 *  complaint's upper end, not its lower. The rest land on the feed. Here
 *  rather than in `run.ts` so the feed's engine strip can report it without
 *  importing the model gateway. */
export const DAILY_RAISE_CAP = 4;

/**
 * Where daydream tells him things: the iPhone app, not WhatsApp (owner,
 * 2026-11-10 — "move all daydream notifications to the apple-app and off
 * whatsapp"). Passed on EVERY raise rather than left to the category's route,
 * because a stored route row wins over the catalogue default and production
 * has one saying WhatsApp. The phone switch is still his: this only closes
 * WhatsApp.
 */
export const DAYDREAM_CHANNELS = { whatsapp: false } as const;

/** The page every note links to, opened on that note. */
export const FEED_PATH = '/jkai/daydreams';

export function noteHref(id: string): string {
  return `${FEED_PATH}?note=${encodeURIComponent(id)}`;
}

export function isThinkKind(kind: string | null | undefined): boolean {
  return !!kind && kind.startsWith(THINK_KIND_PREFIX) && kind.length > THINK_KIND_PREFIX.length;
}

export function outcomeOf(kind: string): string {
  return isThinkKind(kind) ? kind.slice(THINK_KIND_PREFIX.length) : kind;
}

/** The reader's words for the loop's vocabulary — the same the phone uses, so
 *  a note reads the same on both. */
export const OUTCOME_LABEL: Record<Outcome | typeof NEWS_CHANNEL, string> = {
  // Written by the news read (`../news/`), never asked for by the rotation.
  news: NEWS_LABEL,
  correlate: 'A connection',
  efficiency: 'Time saver',
  quality_of_life: 'Quality of life',
  research: 'Research',
  build: 'Build idea',
  health_plan: 'Health plan',
  suggest: 'Worth trying',
  money_analysis: 'Money',
};

/** Where a note can have started: the rotation's channels, the site review, the news. */
export type NoteChannel = Channel | 'site' | typeof NEWS_CHANNEL;

export const CHANNEL_LABEL: Record<NoteChannel, string> = {
  news: NEWS_LABEL,
  health: 'Health',
  home: 'Home',
  mail: 'Mail',
  chat: 'Chat',
  diary: 'Diary',
  money: 'Money',
  research: 'Research',
  site: 'The site',
};

export function outcomeLabel(outcome: string): string {
  return (OUTCOME_LABEL as Record<string, string>)[outcome] ?? 'Noticed';
}

/** The question in the reader's words, the order the phone labels a note. */
export function questionLabel(channel: string | null, outcome: string | null): string | null {
  return channel && outcome ? `${channelLabel(channel)} · ${outcomeLabel(outcome).toLowerCase()}` : null;
}

export function channelLabel(channel: string | null): string {
  return channel ? ((CHANNEL_LABEL as Record<string, string>)[channel] ?? channel) : 'Mixed';
}

function isChannel(s: unknown): s is Channel {
  return typeof s === 'string' && (CHANNELS as readonly string[]).includes(s);
}

/** Which channel a cited TOOL belongs to. `memory_search` and `correlate` read
 *  across channels and say nothing on their own. */
const TOOL_CHANNEL: Record<string, Channel> = {
  health_hub: 'health',
  health_series: 'health',
  health_timeline: 'health',
  activities: 'health',
  ha_find: 'home',
  ha_query_state: 'home',
  ha_get_history: 'home',
  mail_facts: 'mail',
  chat_threads: 'chat',
  diary: 'diary',
  spend: 'money',
  research_web_search: 'research',
  fetch_url: 'research',
};

/** Outcomes that name their channel whatever was cited. */
const OUTCOME_CHANNEL: Partial<Record<string, Channel>> = {
  health_plan: 'health',
  money_analysis: 'money',
  research: 'research',
};

type EvidenceLike = { kind?: unknown; id?: unknown };

/**
 * The channel a note's question started from.
 *
 * The recorded question first. Failing that — a note written before the
 * question was recorded — the channel most of its cited cards came from, then
 * the channel its outcome implies. `null` only for a note that cited nothing
 * but cross-channel reads, which the phone shows under a generic mark.
 */
export function thinkChannelOf(evidence: unknown, outcome: string): NoteChannel | null {
  const refs = Array.isArray(evidence) ? (evidence as EvidenceLike[]) : [];
  for (const e of refs) {
    if (e?.kind === QUESTION_EVIDENCE_KIND && (isChannel(e.id) || e.id === 'site' || e.id === NEWS_CHANNEL)) return e.id as NoteChannel;
  }
  const votes = new Map<Channel, number>();
  for (const e of refs) {
    if (e?.kind !== 'think-card' || typeof e.id !== 'string') continue;
    // A card ref is `<tool>:<args>@<day>` (`tools.ts` makeCard).
    const tool = e.id.slice(0, e.id.indexOf(':') < 0 ? undefined : e.id.indexOf(':'));
    const ch = TOOL_CHANNEL[tool];
    if (ch) votes.set(ch, (votes.get(ch) ?? 0) + 1);
  }
  let best: Channel | null = null;
  let most = 0;
  // CHANNELS order breaks a tie, so the answer never depends on citation order.
  for (const ch of CHANNELS) {
    const n = votes.get(ch) ?? 0;
    if (n > most) {
      best = ch;
      most = n;
    }
  }
  return best ?? OUTCOME_CHANNEL[outcome] ?? null;
}

// ── Rows ───────────────────────────────────────────────────────────────────

/** The columns every reader needs. `notes.server.ts` selects exactly these. */
export interface ThinkRow {
  id: string;
  kind: string;
  title: string;
  narrative: string | null;
  explanation: string;
  evidence: unknown;
  status: string;
  suppressedReason: string | null;
  feedback: string | null;
  createdAt: Date;
  deliveredAt: Date | null;
  note: string | null;
  /** The verdict on the claim (`rulings.server.ts`). Optional so readers that
   *  never show it need not select it. */
  reviewVerdict?: string | null;
  reviewReasoning?: string | null;
  reviewNarrative?: string | null;
  reviewModel?: string | null;
  /** `proposed_actions` — a "Do it for me" plan and what became of it. */
  proposedActions?: unknown;
  /** A stated last day it matters (`shelf.ts`). Optional like the review. */
  relevantUntil?: Date | null;
  /** His one-tap reason (`reasons.ts`), stored as its code. */
  feedbackNote?: string | null;
  /** The ambition it serves (`$lib/brain`). */
  ambitionId?: string | null;
}

/** A ruling on a note's CLAIM — apart from feedback, which is about its kind. */
export interface NoteReview {
  verdict: 'holds' | 'wrong' | 'unclear';
  /** Who ruled: the owner, or a double-check. */
  by: 'owner' | 'check';
  reasoning: string;
  /** What it learned, when wrong. */
  lesson: string | null;
}

const FROM_STORED: Record<string, NoteReview['verdict']> = { verified: 'holds', refuted: 'wrong', uncertain: 'unclear' };

export function noteReview(row: Pick<ThinkRow, 'reviewVerdict' | 'reviewReasoning' | 'reviewNarrative' | 'reviewModel'>): NoteReview | null {
  const verdict = row.reviewVerdict ? FROM_STORED[row.reviewVerdict] : undefined;
  if (!verdict) return null;
  return {
    verdict,
    // Literal, not imported: `lessons.ts`'s OWNER_REVIEWER, kept dependency-free here.
    by: row.reviewModel === 'owner' ? 'owner' : 'check',
    reasoning: row.reviewReasoning ?? '',
    lesson: verdict === 'wrong' ? (row.reviewNarrative ?? null) : null,
  };
}

/**
 * Held-back notes that still belong on the feed: ones that passed their audit
 * and were kept quiet only by the daily cap (`feed_only: …`), by his routing
 * (`notify: …`), or because he keeps turning their kind down. A POSITIVE list —
 * anything else held back (refuted, uncertain, an echo of a settled claim, or a
 * reason nobody has written yet) stays off. `hub-counts.server.ts` counts the
 * Noticed badge by the same three prefixes.
 */
export const FEED_HELD_REASONS = ['feed_only', 'notify:', 'below_threshold'] as const;

/** Statuses a feed never shows: filed away, expired, or put off by the owner. */
const OFF_FEED_STATUSES = new Set(['archived', 'expired', 'snoozed']);

/** Why a note he hid himself is off the feed. Hiding is not an answer: his
 *  rating, if he gave one, stays, and `impact.ts` still counts the note. */
export const HIDDEN_REASON = 'owner: hidden';

/** Is this row a note the feed shows? Rated notes stay, with their verdict. */
export function isOnFeed(row: Pick<ThinkRow, 'kind' | 'status' | 'suppressedReason'>): boolean {
  if (!isThinkKind(row.kind)) return false;
  if (OFF_FEED_STATUSES.has(row.status)) return false;
  if (row.status === 'suppressed') {
    const reason = row.suppressedReason ?? '';
    if (!FEED_HELD_REASONS.some((r) => reason.startsWith(r))) return false;
  }
  return true;
}

/** Is this row one the PHONE shows? The feed, less anything the owner has
 *  muted — a `never` on the note or on its whole kind. */
export function isForPhone(row: Pick<ThinkRow, 'kind' | 'status' | 'suppressedReason' | 'feedback'>, muted: ReadonlySet<string>): boolean {
  return isOnFeed(row) && row.feedback !== 'never_kind' && !muted.has(row.kind);
}

/** How long a note stays on the Today card. */
export const TODAY_WINDOW_HOURS = 48;
/** How many notes the Today card carries. */
export const TODAY_LIMIT = 2;

/**
 * The Today card's notes: the living week plan first, when there is one
 * (`livingPlanId` — it may be up to a week old), then the newest from the last
 * 48 hours the phone may show, less any the owner has already turned down and
 * any that was thought through and is best left.
 * Input need not be sorted; pass a week of rows for the plan to be found.
 */
export function todayNotes<R extends ThinkRow>(rows: R[], muted: ReadonlySet<string>, now: Date): R[] {
  const floor = now.getTime() - TODAY_WINDOW_HOURS * 3_600_000;
  const shown = rows.filter((r) => isForPhone(r, muted) && r.status !== 'dismissed' && !isLeft(readThinking(r.proposedActions)));
  const planId = livingPlanId(shown, now);
  const plan = shown.filter((r) => r.id === planId);
  const recent = shown
    .filter((r) => r.id !== planId && r.createdAt.getTime() >= floor)
    .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
  return [...plan, ...recent].slice(0, TODAY_LIMIT);
}

/**
 * The living week plan (`subjects.ts`): the newest health_plan note from the
 * last week that is still on the feed. One at a time — a revision archives the
 * one before it. A plan that said how long it was for stops being pinned the
 * day after, and an older plan does not take its place.
 */
export function livingPlanId(rows: readonly Pick<ThinkRow, 'id' | 'kind' | 'status' | 'suppressedReason' | 'createdAt' | 'relevantUntil'>[], now: Date): string | null {
  const floor = now.getTime() - PLAN_FRESH_DAYS * 86_400_000;
  let best: { id: string; at: number; until: Date | null } | null = null;
  for (const r of rows) {
    if (r.kind !== 'think_health_plan' || r.status === 'dismissed' || !isOnFeed(r)) continue;
    const at = r.createdAt.getTime();
    if (at >= floor && at <= now.getTime() && (!best || at > best.at)) best = { id: r.id, at, until: r.relevantUntil ?? null };
  }
  if (!best || (best.until && localDayOf(now) > localDayOf(best.until))) return null;
  return best.id;
}

/**
 * The notes one read of the phone's Daydream page carries. What waits for his
 * call goes first whatever its age, then the pinned plan and what is under
 * way, then the newest of the rest: the page counts "to decide" over every
 * note, so a page of only the newest said "4 to decide" and showed none of
 * them. Returned in the order given.
 */
export function phonePage<N extends { bucket: Bucket; living: boolean }>(all: readonly N[], limit: number): N[] {
  const rank = (n: N) => (n.bucket === 'decide' ? 0 : n.living || n.bucket === 'motion' ? 1 : 2);
  const kept = new Set([0, 1, 2].flatMap((r) => all.filter((n) => rank(n) === r)).slice(0, limit));
  return all.filter((n) => kept.has(n));
}

// ── The wire ───────────────────────────────────────────────────────────────

export interface NativeNote {
  id: string;
  outcome: string;
  channel: NoteChannel | null;
  title: string;
  body: string;
  createdAt: string;
  url: string;
  feedback: 'useful' | 'not_useful' | null;
}

/** `never_kind` reads as `not_useful` on the wire — the contract has two
 *  verdicts, and a muted note never reaches the phone to be shown one anyway. */
export function wireFeedback(feedback: string | null): NativeNote['feedback'] {
  if (feedback === 'useful') return 'useful';
  if (feedback === 'not_useful' || feedback === 'never_kind') return 'not_useful';
  return null;
}

export function toNativeNote(row: ThinkRow): NativeNote {
  const outcome = outcomeOf(row.kind);
  return {
    id: row.id,
    outcome,
    channel: thinkChannelOf(row.evidence, outcome),
    title: row.title,
    // The narrative is the note's own audited sentence; the explanation (what
    // it read) stands in only if a row somehow never got one.
    body: row.narrative ?? row.explanation,
    createdAt: row.createdAt.toISOString(),
    url: noteHref(row.id),
    feedback: wireFeedback(row.feedback),
  };
}

// ── Input ──────────────────────────────────────────────────────────────────

export type NoteScope = 'all' | 'health';

/** `?scope=` — absent is every note; anything else unknown is refused. */
export function parseScope(raw: string | null): NoteScope | null {
  if (raw == null || raw.trim() === '' || raw === 'all') return 'all';
  return raw === 'health' ? 'health' : null;
}

/** The Health tab's notes: started from health, or a proposed week. */
export function inScope(note: Pick<NativeNote, 'channel' | 'outcome'>, scope: NoteScope): boolean {
  return scope === 'all' || note.channel === 'health' || note.outcome === 'health_plan';
}

export const NATIVE_LIST_DEFAULT = 5;
export const NATIVE_LIST_MAX = 20;
/** The Daydream page's `?detail=1` read — a month of notes fits. */
export const NATIVE_DETAIL_DEFAULT = 40;
export const NATIVE_DETAIL_MAX = 80;

/** The phone's verdicts, and what each writes. `never` is the kind mute. */
const WIRE_VERDICTS = { useful: 'useful', not_useful: 'not_useful', never: 'never_kind' } as const;
export type StoredVerdict = (typeof WIRE_VERDICTS)[keyof typeof WIRE_VERDICTS];

export function parseFeedbackBody(
  body: unknown,
): { ok: true; id: string; verdict: StoredVerdict } | { ok: false; error: string } {
  if (!body || typeof body !== 'object' || Array.isArray(body)) return { ok: false, error: 'Body must be a JSON object' };
  const b = body as Record<string, unknown>;
  const id = typeof b.id === 'string' ? b.id.trim() : '';
  if (!id || id.length > 200) return { ok: false, error: 'id is required' };
  const verdict = typeof b.verdict === 'string' ? b.verdict : '';
  if (!Object.hasOwn(WIRE_VERDICTS, verdict)) {
    return { ok: false, error: 'verdict must be useful, not_useful or never' };
  }
  return { ok: true, id, verdict: WIRE_VERDICTS[verdict as keyof typeof WIRE_VERDICTS] };
}

// ── The feed page ──────────────────────────────────────────────────────────

/** What the server knows about a note beyond its row: whether its sources can
 *  be re-read (a fact check is possible), the check it started, and the
 *  build-queue item it became. Loaded by `context.server.ts`. */
export interface NoteContext {
  checkable: boolean;
  commission: { id: string; state: string } | null;
  build: { slug: string; status: string; accepted: boolean } | null;
}

export const EMPTY_CONTEXT: NoteContext = { checkable: false, commission: null, build: null };

/** A note as the web feed draws it: the wire note plus what only the page
 *  shows — what it read, whether it went out, the owner's own note — and the
 *  note in plain words (`explain.ts`). */
export interface FeedNote extends NativeNote {
  outcomeLabel: string;
  channelLabel: string;
  /** It interrupted him (WhatsApp / phone); otherwise it waited on the feed. */
  raised: boolean;
  /** `dismissed` — he said not useful or never. */
  turnedDown: boolean;
  /** Its kind is muted: nothing of this outcome will be raised again. */
  kindMuted: boolean;
  /** The ambition it serves. */
  ambitionId?: string;
  kind: string;
  /** The verdict as stored — `never_kind` included, which the wire folds. */
  verdict: string | null;
  /** What it read — code-built, never model prose. */
  read: string;
  ownerNote: string | null;
  /** The body without its `Next:` line. */
  summary: string;
  /** The article a news note was written from, or null. */
  article: { url: string; href: string } | null;
  /** The suggested step, split out of the body. */
  next: string | null;
  /** The last day it matters, when the note gave one. */
  until?: string | null;
  /** Each cited source, in words. */
  sources: SourceLine[];
  checkable: boolean;
  stage: Stage;
  bucket: Bucket;
  commission: NoteContext['commission'];
  build: NoteContext['build'];
  review: NoteReview | null;
  /** "Do it for me": what it would do, or did. Null when the step is not
   *  something it can carry out by itself. */
  act: NoteAct | null;
  /** Taking it further — research, the backlog, a prototype, a watch, a
   *  message, a Home Assistant refresh (`act/follow.ts`). */
  follow: NoteFollow;
  /** The one press that does what it suggests (`act/solution.ts`), or null. */
  solution: SolutionView | null;
  /** Older notes on the same subject this one replaced (`topics.ts`). */
  replaces: Array<{ id: string; title: string }>;
  /** Probably past its date, and why — or null (`shelf.ts`). */
  stale: Staleness | null;
  /** His one-tap reason, or null (`reasons.ts`). */
  reason: Reason | null;
  /** Days the same finding came back and was folded in (`subjects.ts`). */
  seenAgain: string[];
  /** What the second look made of it before he saw it, or null (`second-look.ts`). */
  check: KeptCheck | null;
  /** Where the engine has got to with it, or what it made of it, or null (`proposals/proposal.ts`). */
  thinking: Thinking | null;
  /** What it is about, or null. */
  subject: string | null;
  /** The living week plan — pinned above the list. Set by the loader. */
  living: boolean;
}

/** The follow-ups a note gets — the same for the web card and the phone. */
function followOf(row: ThinkRow, n: NativeNote, split: { summary: string; next: string | null }, review: NoteReview | null, ctx: NoteContext): NoteFollow {
  return noteFollow({
    outcome: n.outcome,
    channel: n.channel,
    title: row.title,
    summary: split.summary,
    next: split.next,
    verdict: row.feedback,
    review,
    sources: describeSources(row.evidence),
    evidence: row.evidence,
    build: ctx.build,
    actions: row.proposedActions,
  });
}

/** His own ruling on the claim answers the note as surely as a rating does. */
function answeredBy(row: ThinkRow, review: NoteReview | null): string | null {
  return row.feedback ?? (review?.by === 'owner' ? `ruled_${review.verdict}` : null);
}

/** A step he handed over that has come to nothing by now is his to answer again. */
const HANDED_FOR_MS = 7 * 86_400_000;

/** With the engine, or a step lately handed to jkai and nothing come of it yet: not his to answer meanwhile. */
const withJkai = (t: Thinking | null, verdict: string | null, now: Date): 'motion' | null =>
  t?.state === 'asked' || t?.state === 'thinking' || (!verdict && t?.proposal?.steps.some((s) => s.takenAt && now.getTime() - Date.parse(s.takenAt) < HANDED_FOR_MS)) ? 'motion' : null;

export function toFeedNote(row: ThinkRow, muted: ReadonlySet<string>, ctx: NoteContext = EMPTY_CONTEXT, now = new Date()): FeedNote {
  const n = toNativeNote(row);
  const split = splitNarrative(n.body);
  const review = noteReview(row);
  const act = noteAct(row.proposedActions, split.next, row.title);
  const follow = followOf(row, n, split, review, ctx);
  const solution = solutionView(row.proposedActions);
  const thinking = readThinking(row.proposedActions);
  const article = articleOf(row.evidence);
  const where = noteStage({ verdict: answeredBy(row, review), commissionState: ctx.commission?.state, build: ctx.build, acted: act?.status === 'done' || solution?.state === 'done', following: withJkai(thinking, row.feedback, now) ?? followStage(follow) });
  return {
    ...n,
    outcomeLabel: outcomeLabel(n.outcome),
    channelLabel: channelLabel(n.channel),
    raised: row.deliveredAt != null,
    turnedDown: row.status === 'dismissed',
    kindMuted: muted.has(row.kind),
    ...(row.ambitionId ? { ambitionId: row.ambitionId } : {}),
    kind: row.kind,
    until: row.relevantUntil ? localDayOf(row.relevantUntil) : null,
    verdict: row.feedback,
    read: row.explanation,
    ownerNote: row.note,
    summary: article ? withoutArticleLine(split.summary) : split.summary,
    article: article && { url: article.url, href: article.href },
    next: split.next,
    sources: describeSources(row.evidence),
    checkable: ctx.checkable,
    stage: where.stage,
    bucket: where.bucket,
    commission: ctx.commission,
    build: ctx.build,
    review,
    act,
    follow,
    solution,
    replaces: readReplaces(row.proposedActions),
    stale: stalenessOf(row, { stage: where.stage, now }),
    reason: reasonOf(row.feedbackNote),
    seenAgain: readSeenAgain(row.proposedActions),
    check: readCheck(row.proposedActions),
    thinking,
    subject: subjectOf(row.evidence),
    living: false,
  };
}

/**
 * The phone's richer note — the fixed `NativeNote` plus optional keys an older
 * app ignores. Same words as the web card.
 */
export interface NativeNoteDetail extends NativeNote {
  summary: string;
  next: string | null;
  sources: string[];
  stage: Stage;
  bucket: Bucket;
  checkable: boolean;
  commissionId: string | null;
  commissionState: string | null;
  review: NoteReview | null;
  act: NoteAct | null;
  /** Taking it further (`act/follow.ts`); an older app ignores it. */
  follow: NoteFollow;
  /** The one-press solution (`act/solution.ts`); an older app ignores it. */
  solution: SolutionView | null;
  replaces: Array<{ id: string; title: string }>;
  /** Probably past its date (`shelf.ts`); an older app ignores it. */
  stale: Staleness | null;
  /** His one-tap reason (`reasons.ts`); an older app ignores it. */
  reason: Reason | null;
  /** Days the same finding came back (`subjects.ts`); an older app ignores it. */
  seenAgain: string[];
  /** The living week plan; set by the loader. An older app ignores it. */
  living: boolean;
}

export function toNativeDetail(row: ThinkRow, ctx: NoteContext = EMPTY_CONTEXT, now = new Date()): NativeNoteDetail {
  const thinking = readThinking(row.proposedActions);
  const plain = toNativeNote(row);
  // The phone has no tile for this, so the note's own words say it.
  const n = isLeft(thinking) ? { ...plain, body: `Thought through, and best left. ${thinking!.why}\n\n${plain.body}` } : plain;
  const split = splitNarrative(n.body);
  const review = noteReview(row);
  const act = noteAct(row.proposedActions, split.next, row.title);
  const follow = followOf(row, n, split, review, ctx);
  const solution = solutionView(row.proposedActions);
  const where = noteStage({ verdict: answeredBy(row, review), commissionState: ctx.commission?.state, build: ctx.build, acted: act?.status === 'done' || solution?.state === 'done', following: withJkai(thinking, row.feedback, now) ?? followStage(follow) });
  return {
    ...n,
    summary: split.summary,
    next: split.next,
    sources: describeSources(row.evidence).map(sourceText),
    stage: where.stage,
    bucket: where.bucket,
    checkable: ctx.checkable,
    commissionId: ctx.commission?.id ?? null,
    commissionState: ctx.commission?.state ?? null,
    review,
    act,
    follow,
    solution,
    replaces: readReplaces(row.proposedActions),
    stale: stalenessOf(row, { stage: where.stage, now }),
    reason: reasonOf(row.feedbackNote),
    seenAgain: readSeenAgain(row.proposedActions),
    living: false,
  };
}
