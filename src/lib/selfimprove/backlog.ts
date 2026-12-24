// src/lib/selfimprove/backlog.ts
//
// The engine's memory between nights.
//
// Every idea used to be a `proposal` string on a run record — write-only text
// nobody (including the next night's model) ever read again. The 19–29 Jul runs
// re-proposed "news digest" and "current time" repeatedly while never retrying
// the three tools that had failed on trivially fixable errors.
//
// A backlog item is keyed by a slug derived from its title, so the same idea
// arriving on five consecutive nights updates one record instead of creating
// five. Failures are recorded ON the item, which is what lets the author prompt
// say "you tried this before and it returned HTTP 405 — do it differently".

import { queryRecords, upsertRecord, getCollectionBySlug, getRecordByKey } from '$lib/datastore';
import {
  COLLECTIONS,
  SYSTEM_ACTOR,
  asData,
  errMsg,
  slugifyIdea,
  type BacklogCitation,
  type BacklogItemData,
  type BacklogNote,
  type BacklogStatus,
} from './types';
// The channel vocabulary lives in the pure module — see `IDEA_SOURCES` there
// for why it cannot live in `./types`.
import { BACKLOG_KINDS, IDEA_SOURCES, type BacklogKind, type IdeaSource } from './board';
import type { Handoff } from './handoff';
import { MAX_BACKLOG_NOTES, MAX_DETAIL, acceptGrooming, normaliseNote, type GroomedBrief } from '$lib/jkai/development-brief';
import { findSameIdea } from './same-idea';

/** An idea as proposed by a producer, before it becomes a record. */
export interface IdeaInput {
  title: string;
  detail: string;
  kind: BacklogItemData['kind'];
  priority?: number;
  /** Which channel this arrived through. Set by the CALL SITE — never read out
   *  of a model's answer, which is why `coercePlan` whitelists its fields. */
  source?: IdeaSource;
  /** What asked, when it has an identity (`thought:<id>`, `doctor:<finding>`).
   *  Recorded on the item's citations so a merge still says who wanted it. */
  ref?: string;
}

/** The lanes that bring new data into the building. Read by the run to decide
 *  whether call-efficiency may start a fresh experiment tonight. */
const NEW_DATA_KINDS: ReadonlyArray<BacklogItemData['kind']> = ['source', 'watch'];

/**
 * Read every backlog item.
 *
 * This used to be one query with `limit: 200` and the comment "the collection
 * is small — tens of rows at most". It is not: production held **410** items on
 * 2026-08-30, so **210 of them sat outside the window** and were invisible to
 * everything that reads this function. `pickWork` could not reach them, which
 * means an idea that was not picked in its first fortnight could never be
 * picked at all — it drops below 200 newer rows sorted by `updatedAt` and stays
 * there, because only being worked on lifts it back up.
 *
 * The datastore clamps a single query at `MAX_LIMIT` = 500, and the collection
 * grows by roughly fifteen a night, so raising the number would have bought
 * about a week. It pages instead.
 */
const PAGE = 500;
/** Refuse to loop forever if the collection ever runs away. 20 pages = 10,000
 *  items, which is far past anything sane and still bounded. */
const MAX_PAGES = 20;

export async function listBacklog(status?: BacklogStatus, opts: { strict?: boolean } = {}): Promise<BacklogItemData[]> {
  try {
    if (!(await getCollectionBySlug(COLLECTIONS.backlog))) return [];
    const items: BacklogItemData[] = [];
    for (let page = 0; page < MAX_PAGES; page++) {
      const { records } = await queryRecords(
        COLLECTIONS.backlog,
        { sort: { field: 'updatedAt', dir: 'desc' }, limit: PAGE, offset: page * PAGE },
        SYSTEM_ACTOR,
      );
      items.push(...records.map((r) => r.data as unknown as BacklogItemData));
      if (records.length < PAGE) break;
    }
    return status ? items.filter((i) => i.status === status) : items;
  } catch (err) {
    if (opts.strict) throw err;
    console.error('[selfimprove] listBacklog failed:', errMsg(err));
    return [];
  }
}

async function put(item: BacklogItemData): Promise<void> {
  if (item.commissionId) throw new Error('Manage this commissioned proposal in Daydream so its approval and history stay together.');
  await upsertRecord(COLLECTIONS.backlog, { key: item.slug, data: asData(item) }, SYSTEM_ACTOR);
}

/**
 * Stamp — or clear — the date a row actually settled.
 *
 * Called on EVERY status transition rather than at each call site, because the
 * one thing that must not happen is a settle path that forgets: a row with no
 * `settledAt` silently falls back to `updatedAt` in the burndown, which is the
 * inaccuracy this field exists to remove.
 *
 * The first stamp wins. Re-parking an already-parked item, or a second failed
 * attempt on a shipped row, is not a new settlement, and letting it rewrite the
 * date would walk every settled item forward to today — the exact behaviour of
 * `updatedAt` that this replaces.
 */
function stampSettled(next: BacklogItemData, at: string): BacklogItemData {
  if (next.status === 'open') {
    // Coming back to open. A row carrying both an open status and a settled
    // date is a contradiction, and the reconstruction would have to guess.
    delete next.settledAt;
    return next;
  }
  if (!next.settledAt) next.settledAt = at;
  return next;
}

/**
 * How many genuinely new ideas may enter the backlog in one night.
 *
 * There was no global cap and there were four call sites — `analyze.ts`, the
 * (since retired) toolsmith twice, and the trace-analyse route — so each one
 * was polite in isolation and the total was whatever they added up to. Since
 * D3 the producers are the nightly question-miner, the think loop's build
 * notes, the workflow doctor's escalations and the trace route. Measured over
 * the fortnight to 2026-08-16 that was 77 added against 14 built; by 2026-08-30
 * the open pile had gone from 148 to **324** and was still climbing.
 *
 * The cap belongs here rather than at the call sites precisely because there
 * are several of them and another is one PR away. Merges (`intakeIdeas`) never
 * count against it — a restatement adds nothing to the pile. Twelve is a little under the
 * observed nightly intake, so the pile stops growing without the engine
 * suddenly proposing nothing.
 */
export const MAX_NEW_IDEAS_PER_NIGHT = 12;

/** An unknown kind becomes `tool`, the cheapest lane. Records written before
 *  `source` and `watch` existed carry `tool` or `feature` and read back
 *  unchanged. */
function coerceKind(kind: unknown): BacklogItemData['kind'] {
  return BACKLOG_KINDS.includes(kind as BacklogKind) ? (kind as BacklogItemData['kind']) : 'tool';
}

/** Owner edits report an invalid kind instead of silently changing it. */
function requireKind(kind: unknown): BacklogItemData['kind'] {
  if (!BACKLOG_KINDS.includes(kind as BacklogKind)) {
    throw new Error(`kind must be one of ${BACKLOG_KINDS.join(', ')}`);
  }
  return kind as BacklogItemData['kind'];
}

/**
 * An unrecognised channel becomes `unattributed`, never a guess at the likely
 * one. The second lock on provenance: `coercePlan` already whitelists the
 * fields it reads out of the author model's JSON, so nothing a model writes
 * can reach this — and if a future call site forgets to name its channel, the
 * row says it does not know rather than claiming a channel it never came from.
 */
function coerceSource(source: unknown): IdeaSource {
  return IDEA_SOURCES.includes(source as IdeaSource) ? (source as IdeaSource) : 'unattributed';
}

/**
 * How far back a SETTLED item still absorbs a restatement.
 *
 * An open item absorbs one at any age — that is the pile the dedup exists to
 * protect. A shipped or parked item absorbs one for a month: long enough that
 * tomorrow's doctor run or think cycle does not re-queue what was just built
 * or just declined, short enough that a genuinely new ask about an old theme
 * is not swallowed by a row nobody has looked at since spring.
 */
export const RECENT_SETTLED_DAYS = 30;

/** Citations kept per item. Newest arrivals win; an item asked for by more
 *  producers than this is not in doubt. */
export const MAX_CITATIONS = 20;

/** What one intake call did, per idea. */
export interface IntakeResult {
  /** Slugs written as new items. */
  added: string[];
  /** Ideas that named an item already queued, and were recorded on it. */
  merged: Array<{ title: string; into: string; exact: boolean }>;
  /** New ideas dropped by `MAX_NEW_IDEAS_PER_NIGHT`. */
  capped: number;
  /** What happened to each input, in input order. `skipped` is an empty title
   *  or a datastore that could not be read (fail-closed). */
  outcomes: Array<'added' | 'merged' | 'capped' | 'skipped'>;
}

/**
 * Record one producer's arrival on a citation list. Same source and ref (or
 * the same wording when there is no ref) is the same asker, arriving again:
 * its count moves, nothing is appended. PURE.
 */
export function mergeCitation(
  existing: readonly BacklogCitation[] | undefined,
  arrival: { source: IdeaSource; ref?: string; title?: string },
  at: string,
): BacklogCitation[] {
  const list = [...(existing ?? [])];
  const key = (c: { source: string; ref?: string; title?: string }) => `${c.source}|${c.ref ?? c.title ?? ''}`;
  const k = key(arrival);
  const i = list.findIndex((c) => key(c) === k);
  if (i >= 0) {
    list[i] = { ...list[i], lastAt: at, count: (list[i].count ?? 1) + 1 };
    return list;
  }
  const c: BacklogCitation = { source: arrival.source, firstAt: at, lastAt: at, count: 1 };
  if (arrival.ref) c.ref = arrival.ref.slice(0, 200);
  if (arrival.title) c.title = arrival.title.slice(0, 200);
  list.push(c);
  return list.slice(-MAX_CITATIONS);
}

/**
 * The queued item a new idea is a restatement of, or null. PURE.
 *
 * Candidates are every item still open, plus anything settled inside
 * `RECENT_SETTLED_DAYS` (shipped: already built; parked or folded: already
 * declined). A folded item hands the arrival on to its survivor, which is
 * where the owner said that idea now lives.
 *
 * **A producer's own distinct identities are never merged with each other.**
 * Two doctor findings on neighbouring nodes of one workflow ("Fix Morning
 * briefing / Read the diary" and "… / Read the calendar") score 0.70 on
 * titles and are still two fixes; two think notes the think loop kept apart
 * have already been judged different claims by `liveEchoOf`. So when the
 * arrival carries a `ref`, an item cited by the SAME source under a DIFFERENT
 * ref is not its twin. Across producers, and for arrivals with no identity,
 * the title rule decides.
 */
export function findIntakeTwin(
  title: string,
  items: readonly BacklogItemData[],
  now = Date.now(),
  arrival?: { source: IdeaSource; ref?: string },
): BacklogItemData | null {
  const since = now - RECENT_SETTLED_DAYS * 86_400_000;
  const ownSibling = (i: BacklogItemData) => {
    if (!arrival?.ref) return false;
    const mine = (i.citations ?? []).filter((c) => c.source === arrival.source && c.ref);
    return mine.length > 0 && !mine.some((c) => c.ref === arrival.ref);
  };
  const live = items.filter((i) => {
    if (i.commissionId) return false;
    if (ownSibling(i)) return false;
    if (i.status === 'open') return true;
    const t = Date.parse(i.settledAt ?? i.updatedAt ?? '');
    return Number.isFinite(t) && t >= since;
  });
  const twin = findSameIdea(title, live);
  if (twin?.foldedInto) return items.find((i) => i.slug === twin.foldedInto) ?? twin;
  return twin;
}

/**
 * The single intake queue (D3, spec 2026-09-25): every producer's ideas enter
 * here.
 *
 * Three outcomes per idea:
 *  - **exact** — an item with this slug already exists. Left alone as before
 *    (its attempt history is worth more than a re-description), but the
 *    arrival is now recorded on its `citations`.
 *  - **merged** — a near-identical title is open, or settled recently
 *    (`findIntakeTwin`). Recorded on that item; nothing new is queued. This is
 *    what stops the think loop, the doctor and the question-miner queueing one
 *    idea three times, and so paying for it three times.
 *  - **added** — genuinely new, up to `MAX_NEW_IDEAS_PER_NIGHT`.
 *
 * A merge never moves the item's `updatedAt`: the burndown dates a drained row
 * by it, and a shipped item re-asked for is not a newly drained one.
 *
 * **Existence is still checked by KEY, never against a list alone.** It used
 * to build a Map from `listBacklog()` when that was capped at 200 rows, so an
 * idea whose slug had fallen outside the window was written fresh — erasing
 * its history and resurrecting shipped work. The list now pages, and is used
 * for the similarity pass; the per-slug read stays the authority for exact
 * existence and still fails CLOSED.
 */
export async function intakeIdeas(ideas: IdeaInput[]): Promise<IntakeResult> {
  const result: IntakeResult = { added: [], merged: [], capped: 0, outcomes: [] };
  if (ideas.length === 0) return result;
  const now = new Date().toISOString();
  const all = await listBacklog();

  // The cap has to count what the OTHER call sites already added, or it is a
  // per-call limit wearing a per-night name. A rolling 24 hours rather than a
  // calendar day: nothing useful happens at a midnight boundary.
  const since = Date.now() - 24 * 60 * 60 * 1000;
  const recent = all.filter((i) => {
    const t = Date.parse(i.createdAt ?? '');
    return Number.isFinite(t) && t >= since;
  }).length;
  const budget = MAX_NEW_IDEAS_PER_NIGHT - recent;

  for (const idea of ideas) {
    result.outcomes.push(await intakeOne(idea, all, budget, result, now));
  }
  if (result.capped) {
    console.log(`[selfimprove] backlog intake capped — ${result.capped} new idea(s) dropped, ${recent} already added in the last 24h`);
  }
  if (result.added.length) {
    const { groomAfterIntake } = await import('./backlog-room.server');
    await groomAfterIntake();
  }
  return result;
}

/** One idea through the three outcomes. `all` grows with each addition so
 *  later ideas in the same call compare against it. */
async function intakeOne(
  idea: IdeaInput,
  all: BacklogItemData[],
  budget: number,
  result: IntakeResult,
  now: string,
): Promise<IntakeResult['outcomes'][number]> {
  const title = (idea.title ?? '').trim();
  if (!title) return 'skipped';
  const slug = slugifyIdea(title);
  if (!slug) return 'skipped';
  const source = coerceSource(idea.source);
  const arrival = { source, ref: idea.ref, title };

  // Exact: the record by key, fail-closed.
  const existing = await readForIntake(slug);
  if (existing === 'unknown') return 'skipped';
  if (existing) {
    await cite(existing, arrival, now);
    result.merged.push({ title, into: existing.slug, exact: true });
    return 'merged';
  }

  // Near-identical: the same idea under other words.
  const twin = findIntakeTwin(title, all, Date.now(), arrival);
  if (twin) {
    const fresh = await readForIntake(twin.slug);
    if (!fresh || fresh === 'unknown') return 'skipped';
    const next = await cite(fresh, arrival, now);
    if (next) Object.assign(twin, next);
    result.merged.push({ title, into: twin.slug, exact: false });
    return 'merged';
  }

  if (result.added.length >= budget) {
    result.capped++;
    return 'capped';
  }
  const item: BacklogItemData = {
    slug,
    title: title.slice(0, 200),
    detail: (idea.detail ?? '').slice(0, 2000),
    kind: coerceKind(idea.kind),
    status: 'open',
    priority: Math.min(5, Math.max(1, Math.round(idea.priority ?? 3))),
    attempts: 0,
    source,
    citations: mergeCitation(undefined, arrival, now),
    createdAt: now,
    updatedAt: now,
  };
  try {
    await put(item);
    result.added.push(slug);
    all.push(item);
    return 'added';
  } catch (err) {
    console.error('[selfimprove] intake upsert failed:', errMsg(err));
    return 'skipped';
  }
}

/**
 * The historical entry point: intake, answering only with the slugs created.
 * Kept because the run's action list and the trace route read exactly that.
 */
export async function addIdeas(ideas: IdeaInput[]): Promise<string[]> {
  return (await intakeIdeas(ideas)).added;
}

/** Append an arrival to an item's citations. Soft: a merge that cannot be
 *  recorded must not cost the producer its run. */
async function cite(
  item: BacklogItemData,
  arrival: { source: IdeaSource; ref?: string; title?: string },
  at: string,
): Promise<BacklogItemData | null> {
  const next: BacklogItemData = { ...item, citations: mergeCitation(item.citations, arrival, at) };
  try {
    await put(next);
    return next;
  } catch (err) {
    console.error('[selfimprove] intake citation failed:', errMsg(err));
    return null;
  }
}

/**
 * The item with this slug, `null` when there is none, or `'unknown'` when the
 * datastore could not say.
 *
 * Fails CLOSED — an unreadable datastore is `'unknown'` and the caller skips
 * the idea rather than overwriting a record it could not read. Losing one
 * night's idea is recoverable; erasing an item's attempt history is not.
 */
async function readForIntake(slug: string): Promise<BacklogItemData | null | 'unknown'> {
  try {
    const rec = await getRecordByKey(COLLECTIONS.backlog, slug, SYSTEM_ACTOR);
    return rec ? (rec.data as unknown as BacklogItemData) : null;
  } catch (err) {
    const code = (err as { code?: string } | null)?.code;
    if (code === 'not_found') return null;
    console.error('[selfimprove] intake read failed:', errMsg(err));
    return 'unknown';
  }
}

/**
 * Has the owner said yes to spending on this item?
 *
 * The owner's tap for the costly lanes (a repo build, a watch) is an ACCEPTED
 * brief: `grooming.acceptedAt` is stamped only when a person saves the groomed
 * brief from the backlog editor (`acceptGrooming`, reached from the two owner
 * routes and nothing unattended). It replaced the appetite ledger's
 * `decidedBy: 'owner'` when that ledger was retired (D3, 2026-09-26). A board
 * stage is DERIVED from this, never the other way: `stageFor` labels an untried
 * row Accepted only when this is true (`isTapped` in `board.ts`), else Proposed.
 */
export function isOwnerAccepted(item: Pick<BacklogItemData, 'grooming'>): boolean {
  return Boolean(item.grooming?.acceptedAt);
}

/** Attempts after which an idea is left alone — it is almost certainly not
 *  buildable as described, and retrying forever starves everything else. */
export const MAX_ATTEMPTS = 4;

/**
 * Pick the next items to work on.
 *
 * The old sort was `attempts ASC, then priority`, which reads as "try a fresh
 * idea before a fourth retry" and behaves as "never retry anything". With
 * twelve to seventeen brand-new `attempts: 0` items arriving nightly, the
 * untried pile is always larger than the nightly limit, so anything that failed
 * once fell permanently behind it. The `attempts < 4` retry budget and the
 * `lastError` feedback — the entire reason `backlog.ts` exists, and the thing
 * the author prompt reads to say "you tried this and it returned HTTP 405" —
 * were dead in practice: 31 lifetime repair attempts for 1 ship.
 *
 * So reserve a slice for work already in progress instead of ranking one class
 * wholly above the other. Priority leads within each class, because that is
 * what priority is for; `updatedAt` breaks ties so a run cannot pick the same
 * item twice in a row purely by list order.
 *
 * The split is deliberately not 50/50. Untried ideas should still lead — a
 * fresh idea is usually cheaper than a fourth attempt at a hard one — but
 * "usually" is not "always", which is what the old sort encoded.
 */
const RETRY_SHARE = 1 / 3;

export function pickWork(
  items: BacklogItemData[],
  kind: BacklogItemData['kind'] | ReadonlyArray<BacklogItemData['kind']>,
  limit: number,
): BacklogItemData[] {
  if (limit <= 0) return [];
  const kinds: ReadonlyArray<BacklogItemData['kind']> = typeof kind === 'string' ? [kind] : kind;
  const open = items.filter(
    (i) => i.status === 'open' && !i.commissionId && !i.buildRef && kinds.includes(i.kind) && i.attempts < MAX_ATTEMPTS,
  );
  const rank = (a: BacklogItemData, b: BacklogItemData) =>
    a.priority - b.priority || (a.updatedAt ?? '').localeCompare(b.updatedAt ?? '');

  // A single slot has no room to reserve anything, so let priority decide
  // outright and break a tie toward work already started — reserving the only
  // slot for retries would be the original bug with the classes swapped.
  if (limit === 1) {
    const best = [...open].sort((a, b) => rank(a, b) || b.attempts - a.attempts)[0];
    return best ? [best] : [];
  }

  const untried = open.filter((i) => i.attempts === 0).sort(rank);
  const retries = open.filter((i) => i.attempts > 0).sort(rank);

  // At least one retry slot whenever a retry exists — `Math.floor(2/3)` is 0,
  // and the propose phase runs at a limit of 2, so a bare proportion would have
  // left features never retried at all.
  const retrySlots = retries.length ? Math.max(1, Math.floor(limit * RETRY_SHARE)) : 0;
  const picked = [
    ...untried.slice(0, limit - retrySlots),
    ...retries.slice(0, retrySlots),
  ];

  // Backfill: if one class was short, the other takes the spare slots rather
  // than the run doing less work than its cap allows.
  if (picked.length < limit) {
    const seen = new Set(picked.map((i) => i.slug));
    for (const i of [...untried, ...retries]) {
      if (picked.length >= limit) break;
      if (!seen.has(i.slug)) {
        picked.push(i);
        seen.add(i.slug);
      }
    }
  }
  return picked.slice(0, limit);
}

/** Is there open work in a lane that brings new data in? Read by the run to
 *  decide whether call-efficiency may start a fresh experiment tonight. */
export function hasOpenNewDataWork(items: BacklogItemData[]): boolean {
  return items.some(
    (i) => i.status === 'open' && i.attempts < MAX_ATTEMPTS && NEW_DATA_KINDS.includes(i.kind),
  );
}

// ── Owner edits from the queue board ───────────────────────────────────────
//
// Everything above this line is written by the engine, at night, and forgives
// a failure by logging it — a ledger that cannot be written must not cost the
// run that tried. These are the opposite: a person clicked something and is
// watching for it to happen, so they THROW and the route reports the failure.

export interface OwnerBacklogInput {
  epicSlug?: string;
  title: string;
  detail: string;
  /** Validated against BACKLOG_KINDS at the write boundary. */
  kind: string;
  priority: number;
  /** Accepted structured brief. Omitted to preserve an existing one. */
  grooming?: unknown;
}

export type OwnerBacklogUpdate = OwnerBacklogInput;

export interface NewBacklogItem extends OwnerBacklogInput {
  /** Told apart from another item of the same name. */
  slug?: string;
  /** Already on its way to Claude Code. Written with the item, so nothing merges it away in between. */
  handoff?: Handoff;
}

/**
 * Add a feature directly from the backlog room.
 *
 * This deliberately bypasses `MAX_NEW_IDEAS_PER_NIGHT`: that cap prevents the
 * unattended proposal phases from flooding the queue, not the owner from
 * writing down work. It still uses the same slug key and refuses duplicates,
 * preserving the engine's one-record-per-idea invariant.
 */
export async function createBacklogItem(input: NewBacklogItem): Promise<BacklogItemData> {
  const title = (input.title ?? '').trim();
  if (!title) throw new Error('a backlog feature needs a title');
  const slug = input.slug ?? slugifyIdea(title);
  if (!slug) throw new Error('the title could not produce a backlog identifier');

  try {
    await mustGet(slug);
    throw new Error(`a backlog feature named “${title.slice(0, 80)}” already exists`);
  } catch (err) {
    if ((err as { code?: string } | null)?.code !== 'not_found' && !errMsg(err).startsWith('no backlog item')) {
      throw err;
    }
  }

  const now = new Date().toISOString();
  const item: BacklogItemData = {
    slug,
    title: title.slice(0, 200),
    detail: (input.detail ?? '').trim().slice(0, MAX_DETAIL),
    kind: requireKind(input.kind),
    status: 'open',
    priority: clampPriority(input.priority),
    attempts: 0,
    source: 'owner',
    createdAt: now,
    updatedAt: now,
  };
  if (input.epicSlug) item.epicSlug = input.epicSlug;
  if (input.grooming) item.grooming = acceptGrooming(input.grooming, now);
  if (input.handoff) {
    if (!isOwnerAccepted(item)) throw new Error('only an accepted item goes to Claude Code');
    item.handoff = input.handoff;
  }
  await put(item);
  const { groomAfterIntake } = await import('./backlog-room.server');
  await groomAfterIntake();
  return (await getBacklogItem(item.slug)) ?? item;
}

/**
 * Edit the fields a person owns without rewriting engine history.
 *
 * The slug stays stable when the title changes. Attempt counts, failures,
 * source attribution and artifact references are receipts, not form fields.
 * A shipped item's kind and status are similarly facts and cannot be revised
 * into a fresh piece of work from this surface.
 */
export async function updateBacklogItem(
  slug: string,
  input: OwnerBacklogUpdate,
): Promise<BacklogItemData> {
  const item = await mustGet(slug);
  const title = (input.title ?? '').trim();
  if (!title) throw new Error('a backlog feature needs a title');
  const kind = requireKind(input.kind);
  if (item.status === 'shipped' && kind !== item.kind) {
    throw new Error('a shipped feature cannot change kind');
  }

  const next: BacklogItemData = {
    ...item,
    title: title.slice(0, 200),
    detail: (input.detail ?? '').trim().slice(0, MAX_DETAIL),
    kind,
    priority: clampPriority(input.priority),
    updatedAt: new Date().toISOString(),
  };
  if (input.grooming) next.grooming = acceptGrooming(input.grooming, next.updatedAt);

  await put(next);
  return next;
}

/**
 * Keep a groomed brief on its item WITHOUT accepting it, so the person who
 * asked for it can read it and answer later, or on another screen.
 *
 * Nothing builds from a draft: every lane that spends reads
 * `grooming.acceptedAt` (`isOwnerAccepted`), which is stripped here and is
 * stamped only by `acceptGrooming`. An item already accepted is left alone.
 */
export async function saveBriefDraft(slug: string, grooming: GroomedBrief): Promise<BacklogItemData> {
  const item = await mustGet(slug);
  if (item.status !== 'open') throw new Error('that idea is no longer open');
  if (isOwnerAccepted(item)) return item;
  const draft: GroomedBrief = { ...grooming };
  delete draft.acceptedAt;
  const next: BacklogItemData = { ...item, grooming: draft, updatedAt: new Date().toISOString() };
  await put(next);
  return next;
}

/**
 * Remove an item from the backlog while retaining a tombstone.
 *
 * Hard deletion would let the nightly proposer recreate the same slug at zero
 * attempts. `removedAt` makes it disappear from the board; `abandoned` keeps
 * open work out of every picker. A shipped row keeps that status because the
 * artifact having shipped is immutable history.
 */
export async function removeBacklogItem(slug: string): Promise<BacklogItemData> {
  const item = await mustGet(slug);
  const now = new Date().toISOString();
  const next: BacklogItemData = {
    ...item,
    status: item.status === 'shipped' ? 'shipped' : 'abandoned',
    removedAt: now,
    removedBy: 'owner',
    parkedReason: item.status === 'shipped' ? item.parkedReason : 'Removed from the backlog by the owner',
    updatedAt: now,
  };
  await put(stampSettled(next, now));
  return next;
}

/**
 * Leave a note on one item.
 *
 * The one field on a backlog record that is neither a measurement nor a model
 * output. Everything else a person can change here is a property of the work —
 * its priority, its kind, its brief; this is what somebody said ABOUT it, and
 * it is what makes an item something that can be discussed across two sittings
 * rather than re-derived each time the editor opens.
 *
 * Notes are additive JSON on the record, so no migration. Oldest are dropped
 * first at the cap: a thread that has run long is worth its recent end.
 *
 * `updatedAt` moves, following the datastore convention rather than writing
 * around it. That is safe only because the burndown reads `settledAt` for a
 * settled row — an open row's `updatedAt` dates nothing the chart draws.
 */
export async function addBacklogNote(
  slug: string,
  text: string,
  author: BacklogNote['author'] = 'owner',
): Promise<BacklogItemData> {
  const item = await mustGet(slug);
  const now = new Date().toISOString();
  const note = normaliseNote({ text }, author, now);
  if (!note) throw new Error('a note needs some text');
  const next: BacklogItemData = {
    ...item,
    notes: [...(item.notes ?? []), note].slice(-MAX_BACKLOG_NOTES),
    updatedAt: now,
  };
  await put(next);
  return next;
}

/** Remove one note by id. Nothing else on the item moves. */
export async function removeBacklogNote(slug: string, id: string): Promise<BacklogItemData> {
  const item = await mustGet(slug);
  const notes = (item.notes ?? []).filter((n) => n.id !== id);
  if (notes.length === (item.notes ?? []).length) throw new Error(`no note ${id} on “${slug}”`);
  const next: BacklogItemData = { ...item, notes, updatedAt: new Date().toISOString() };
  await put(next);
  return next;
}

/** One item, or null. The read half of `mustGet`, for callers that want to
 *  check a row before writing it rather than fail on it. */
export async function getBacklogItem(slug: string): Promise<BacklogItemData | null> {
  try {
    return await mustGet(slug);
  } catch {
    return null;
  }
}

/** Clamp to the 1..5 the rest of the engine assumes. */
function clampPriority(n: unknown): number {
  const v = Math.round(Number(n));
  if (!Number.isFinite(v)) return 3;
  return Math.min(5, Math.max(1, v));
}

/**
 * Read one item or fail loudly.
 *
 * `getRecordByKey` THROWS a `not_found` DatastoreError rather than returning
 * null — `readForIntake` above relies on exactly that — so this turns it
 * into a message a person clicking a button can read.
 */
async function mustGet(slug: string): Promise<BacklogItemData> {
  try {
    const rec = await getRecordByKey(COLLECTIONS.backlog, slug, SYSTEM_ACTOR);
    if (!rec) throw new Error(`no backlog item “${slug}”`);
    return rec.data as unknown as BacklogItemData;
  } catch (err) {
    if ((err as { code?: string } | null)?.code === 'not_found') {
      const missing = new Error(`no backlog item “${slug}”`) as Error & { code?: string };
      missing.code = 'not_found';
      throw missing;
    }
    throw err;
  }
}

/**
 * Reprioritise. The single highest-leverage owner lever in the room: `pickWork`
 * ranks on `priority` within each class, and on 2026-09-04 **280 of 352 open
 * items sat at priority 2**, so the ordering that decides tonight's work was
 * effectively arbitrary.
 */
export async function setPriority(slug: string, priority: number): Promise<BacklogItemData> {
  const item = await mustGet(slug);
  const next: BacklogItemData = {
    ...item,
    priority: clampPriority(priority),
    updatedAt: new Date().toISOString(),
  };
  await put(next);
  return next;
}

/** Group an item into a board swimlane, or clear it with `null`. */
export async function setEpic(slug: string, epicSlug: string | null): Promise<BacklogItemData> {
  const item = await mustGet(slug);
  const next: BacklogItemData = { ...item, updatedAt: new Date().toISOString() };
  if (epicSlug) next.epicSlug = epicSlug.slice(0, 120);
  else delete next.epicSlug;
  await put(next);
  return next;
}

/**
 * Park an item, or put a parked one back.
 *
 * **A `shipped` item may not be parked.** Parking writes `abandoned`, which on
 * a shipped row erases the only field saying it shipped; putting it back would
 * then write `open`, and since a shipped item's `attempts` are well under the
 * ceiling, `pickWork` would hand it straight back to the toolsmith to build a
 * second time. Nothing is gained by parking one either — the row already
 * exists, and `addIdeas` checks existence by key, so the idea cannot be
 * re-proposed regardless.
 *
 * Re-opening normally does NOT reset `attempts`: the retry budget is the
 * memory of what has been tried. The exception is an item that is parked
 * BECAUSE it exhausted that budget — there, leaving the count alone makes
 * "put it back" a silent no-op, since the item is still `open` and still over
 * the ceiling. The owner asking for it again is the override, so the count
 * resets and `lastError` is kept, which is what the author prompt reads.
 */
export async function setParked(
  slug: string,
  parked: boolean,
  reason?: string,
): Promise<BacklogItemData> {
  const item = await mustGet(slug);
  if (item.status === 'shipped') {
    throw new Error(`“${item.title.slice(0, 80)}” has already shipped — it cannot be parked`);
  }
  const now = new Date().toISOString();
  const next: BacklogItemData = {
    ...item,
    status: parked ? 'abandoned' : 'open',
    updatedAt: now,
  };
  if (parked) {
    if (reason) next.parkedReason = reason.slice(0, 300);
  } else {
    if (next.attempts >= MAX_ATTEMPTS) next.attempts = 0;
    delete next.buildRef;
    delete next.parkedReason;
    delete next.foldedInto;
  }
  await put(stampSettled(next, now));
  return next;
}

/**
 * Reprioritise or park several items in one call.
 *
 * The board's bulk buttons act on a selection, and doing that as N separate
 * requests meant N full page reloads — each one re-paging the datastore and
 * re-running the whole `already served` sweep. One request, one reload.
 *
 * Partial success is REPORTED, not swallowed: a shipped item refuses to be
 * parked, and a selection of twenty containing one of them must not look like
 * a clean success or a total failure.
 */
export interface BulkResult {
  changed: string[];
  failed: Array<{ slug: string; error: string }>;
}

async function bulk(
  slugs: string[],
  apply: (slug: string) => Promise<unknown>,
): Promise<BulkResult> {
  const out: BulkResult = { changed: [], failed: [] };
  for (const slug of [...new Set(slugs.filter(Boolean))]) {
    try {
      await apply(slug);
      out.changed.push(slug);
    } catch (err) {
      out.failed.push({ slug, error: errMsg(err) });
    }
  }
  return out;
}

export function setPriorityMany(slugs: string[], priority: number): Promise<BulkResult> {
  return bulk(slugs, (slug) => setPriority(slug, priority));
}

export function setParkedMany(slugs: string[], parked: boolean, reason?: string): Promise<BulkResult> {
  return bulk(slugs, (slug) => setParked(slug, parked, reason));
}

/** Which of a fold's members survives.
 *
 *  Highest priority first, then most attempts: the item carrying attempt
 *  history and a `lastError` is the record worth keeping, for the same reason
 *  `addIdeas` refuses to rewrite an existing slug rather than re-describing it.
 *  Exported so the rule is testable without a datastore. */
export function pickFoldSurvivor(items: BacklogItemData[]): BacklogItemData | null {
  if (items.length === 0) return null;
  return [...items].sort(
    (a, b) => a.priority - b.priority || b.attempts - a.attempts || a.slug.localeCompare(b.slug),
  )[0];
}

export interface FoldResult {
  survivor: string;
  folded: string[];
}

/**
 * Fold restatements of one idea into a single item.
 *
 * The measured problem this exists for: a random 70-row sample of the queue on
 * 2026-09-04 collapsed to about twelve subjects, and four items on the
 * "bank/PayPal duplicate charges" theme had already SHIPPED while five more
 * asking for the same thing were still open. The engine cannot see that; a
 * person can, in one glance, and until now had no way to act on it.
 *
 * Losers are marked `abandoned` with a pointer, never deleted — see
 * `foldedInto` in `types.ts` for why deletion would resurrect them.
 */
export async function foldItems(slugs: string[], into?: string): Promise<FoldResult> {
  const unique = [...new Set(slugs.filter(Boolean))];
  if (unique.length < 2) throw new Error('folding needs at least two items');
  const items = await Promise.all(unique.map((s) => mustGet(s)));
  if (items.some(item => item.commissionId)) throw new Error('Manage commissioned proposals in Daydream; their approved scope cannot be folded into another build.');

  // Same reason `setParked` refuses one: the losers of a fold are marked
  // `abandoned`, and doing that to a shipped row would erase the fact that it
  // shipped. Fold the open restatements together and leave the built thing
  // alone — the "already served" flag is what points at it.
  const built = items.find((i) => i.status === 'shipped');
  if (built) {
    throw new Error(`“${built.title.slice(0, 80)}” has already shipped — fold the open ideas instead`);
  }

  const explicit = into ? items.find((i) => i.slug === into) : undefined;
  if (into && !explicit) throw new Error(`survivor ${into} is not one of the folded items`);
  const survivor = explicit ?? pickFoldSurvivor(items);
  if (!survivor) throw new Error('no survivor could be chosen');

  const losers = items.filter((i) => i.slug !== survivor.slug);
  const now = new Date().toISOString();

  for (const l of losers) {
    await put(
      stampSettled(
        {
          ...l,
          status: 'abandoned',
          foldedInto: survivor.slug,
          parkedReason: `Folded into “${survivor.title.slice(0, 120)}”`,
          updatedAt: now,
        },
        now,
      ),
    );
  }
  await put({
    ...survivor,
    // Cumulative: folding twice into the same survivor adds up rather than
    // overwriting, so the count keeps meaning "restatements absorbed".
    foldedCount: (survivor.foldedCount ?? 0) + losers.length,
    updatedAt: now,
  });

  return { survivor: survivor.slug, folded: losers.map((l) => l.slug) };
}

/**
 * Record where an accepted item has got to with Claude Code. Live is shipped, so
 * the board and its burndown count it. Throws when the item is not his yes.
 */
export async function setHandoff(slug: string, handoff: Handoff): Promise<void> {
  const item = await mustGet(slug);
  if (!isOwnerAccepted(item)) throw new Error('only an accepted item goes to Claude Code');
  const now = new Date().toISOString();
  await put(stampSettled({ ...item, handoff, status: handoff.state === 'live' ? 'shipped' : 'open', prUrl: handoff.prUrl ?? item.prUrl, updatedAt: now }, handoff.liveAt ?? now));
}

/** Record the outcome of an attempt against an item. Best-effort. */
export async function markAttempt(
  item: BacklogItemData,
  outcome: { status: BacklogStatus; error?: string; runId?: string; prUrl?: string; buildRef?: string },
): Promise<void> {
  const now = new Date().toISOString();
  const next: BacklogItemData = {
    ...item,
    status: outcome.status,
    attempts: item.attempts + 1,
    lastError: outcome.error ? outcome.error.slice(0, 500) : undefined,
    lastAttemptRunId: outcome.runId,
    prUrl: outcome.prUrl ?? item.prUrl,
    buildRef: outcome.buildRef ?? item.buildRef,
    updatedAt: now,
  };
  try {
    await put(stampSettled(next, now));
  } catch (err) {
    console.error('[selfimprove] markAttempt failed:', errMsg(err));
  }
}
