// src/lib/daydream/mail-room.server.ts
//
// The source backlog's queries, for the think loop's `backlog` tool, the drain
// and the Mail room page. Every read is scoped to the owner in the query
// (`spaceIn(…, OWNER_INTEL_SCOPE)`): a member's mailbox may be linked, and a
// member's correspondence is not his.
//
// Main READS `facts` and WRITES only the three consideration columns. Intake
// and extraction are SR-Jkai-Core's (`intel/source-backlog.ts`).

import { and, desc, eq, gte, ilike, inArray, isNotNull, isNull, lt, lte, notInArray, or, sql } from 'drizzle-orm';
import { db } from '$lib/db';
import { appSettings, daydreamThoughts, sourceBacklog } from '$lib/db/schema';
import { inOrder, rankItem, type Ranked } from './rank';
import { newestOfEach } from './repeats';
import { OWNER_INTEL_SCOPE, spaceIn } from '$lib/intel-client/scope';
import { getSetting } from '$lib/server/models/settings';
import {
  BACKLOG_SOURCES,
  SOURCE_LABEL,
  addDays,
  dueText,
  isCategory,
  readBackfill,
  readFacts,
  readLastRun,
  readToday,
  searchText,
  sourceHref,
  timeCritical,
  totalsText,
  worthALook,
  type BacklogItem,
  type BacklogSource,
  type MailRoomDeck,
  type TotalRow,
} from './mail-room';
import { REFERENCE_WORDS, actionable, routineIds, travelMail, type TravelMail, type TravelMessage, type TravelType } from './travel-bookings';

const owner = () => spaceIn(sourceBacklog.spaceId, OWNER_INTEL_SCOPE);
export const read = () => and(owner(), eq(sourceBacklog.state, 'extracted'), isNotNull(sourceBacklog.facts));

export const COLUMNS = {
  id: sourceBacklog.id,
  source: sourceBacklog.source,
  refId: sourceBacklog.refId,
  accountEmail: sourceBacklog.accountEmail,
  observedAt: sourceBacklog.observedAt,
  kind: sourceBacklog.kind,
  title: sourceBacklog.title,
  senderDomain: sourceBacklog.senderDomain,
  category: sourceBacklog.category,
  needsAction: sourceBacklog.needsAction,
  actionBy: sourceBacklog.actionBy,
  model: sourceBacklog.model,
  consideration: sourceBacklog.consideration,
  facts: sourceBacklog.facts,
};

type Row = { [K in keyof typeof COLUMNS]: (typeof COLUMNS)[K]['_']['data'] | null };

export function toItem(r: Row): BacklogItem {
  const source = (BACKLOG_SOURCES as readonly string[]).includes(r.source ?? '') ? (r.source as BacklogSource) : 'gmail';
  return {
    id: r.id!,
    source,
    refId: r.refId ?? '',
    accountEmail: r.accountEmail ?? '',
    observedAt: (r.observedAt ?? new Date(0)).toISOString(),
    kind: r.kind,
    title: r.title,
    senderDomain: r.senderDomain,
    category: r.category,
    needsAction: r.needsAction === true,
    actionBy: r.actionBy,
    model: r.model,
    consideration: r.consideration,
    facts: readFacts(r.facts),
  };
}

function clampInt(raw: unknown, lo: number, hi: number, dflt: number): number {
  const n = Number(raw);
  return Number.isFinite(n) ? Math.min(hi, Math.max(lo, Math.round(n))) : dflt;
}

/** Escape LIKE wildcards so a model's `%` is a character, not a scan. */
function likeTerm(q: string): string {
  return `%${q.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;
}

const utcDay = (d: Date) => d.toISOString().slice(0, 10);

/** Far enough back that a trip booked a year ahead still has its confirmation. */
const TRAVEL_DAYS = 400;
const TRAVEL_SCAN = 1500;

/** His travel mail, sorted into bookings. */
export async function travelBookings(now: Date): Promise<TravelMail> {
  const words = `\\m(${REFERENCE_WORDS.join('|')})\\M`;
  const rows = await db
    .select(COLUMNS)
    .from(sourceBacklog)
    .where(
      and(
        read(),
        eq(sourceBacklog.source, 'gmail'),
        gte(sourceBacklog.observedAt, new Date(now.getTime() - TRAVEL_DAYS * 86_400_000)),
        // Feedback and refund mail is not always filed under travel; its reference is what ties it to a trip.
        or(eq(sourceBacklog.category, 'travel'), sql`${sourceBacklog.title} ~* ${words}`, sql`${sourceBacklog.facts}->>'summary' ~* ${words}`),
      ),
    )
    .orderBy(desc(sourceBacklog.observedAt))
    .limit(TRAVEL_SCAN);
  return travelMail(rows.map(toItem), utcDay(now));
}

/** How far behind today a missed deadline is still listed. */
const OVERDUE_WINDOW_DAYS = 14;

/**
 * What needs something from him: dated inside the window, or undated and
 * recent. Routine feedback on a finished journey is left out.
 */
export async function dueItems(opts: { daysAhead: number; limit: number }, now = new Date()): Promise<BacklogItem[]> {
  const today = utcDay(now);
  const routine = routineIds(await travelBookings(now));
  const rows = await db
    .select(COLUMNS)
    .from(sourceBacklog)
    .where(
      and(
        read(),
        eq(sourceBacklog.needsAction, true),
        routine.length ? notInArray(sourceBacklog.id, routine) : undefined,
        // Ticked off on the one list (`$lib/today/mail-asks.server`).
        sql`${sourceBacklog.facts} ->> 'doneAt' IS NULL`,
        or(
          and(gte(sourceBacklog.actionBy, addDays(today, -OVERDUE_WINDOW_DAYS)), lte(sourceBacklog.actionBy, addDays(today, opts.daysAhead))),
          and(isNull(sourceBacklog.actionBy), gte(sourceBacklog.observedAt, new Date(now.getTime() - 30 * 86_400_000))),
        ),
      ),
    )
    .orderBy(sql`${sourceBacklog.actionBy} ASC NULLS LAST`, desc(sourceBacklog.observedAt))
    .limit(opts.limit);
  return rows.map(toItem);
}

/** These rows, in no order. */
export async function itemsById(ids: readonly string[]): Promise<BacklogItem[]> {
  if (!ids.length) return [];
  return (await db.select(COLUMNS).from(sourceBacklog).where(and(read(), inArray(sourceBacklog.id, [...new Set(ids)])))).map(toItem);
}

export interface BacklogSearch {
  query?: string;
  category?: string;
  sender?: string;
  daysBack: number;
  limit: number;
}

function searchWhere(opts: BacklogSearch, now: Date) {
  const q = opts.query ? likeTerm(opts.query) : null;
  return and(
    read(),
    gte(sourceBacklog.observedAt, new Date(now.getTime() - opts.daysBack * 86_400_000)),
    opts.category ? eq(sourceBacklog.category, opts.category) : undefined,
    opts.sender ? ilike(sourceBacklog.senderDomain, likeTerm(opts.sender)) : undefined,
    q
      ? or(
          sql`${sourceBacklog.facts}->>'summary' ILIKE ${q}`,
          sql`(${sourceBacklog.facts}->'parties')::text ILIKE ${q}`,
          sql`(${sourceBacklog.facts}->'documents')::text ILIKE ${q}`,
          ilike(sourceBacklog.senderDomain, q),
        )
      : undefined,
  );
}

export async function searchItems(opts: BacklogSearch, now = new Date()): Promise<{ items: BacklogItem[]; total: number }> {
  const where = searchWhere(opts, now);
  const [rows, [count]] = await Promise.all([
    db.select(COLUMNS).from(sourceBacklog).where(where).orderBy(desc(sourceBacklog.observedAt)).limit(opts.limit),
    db.select({ n: sql<number>`count(*)::int` }).from(sourceBacklog).where(where),
  ]);
  return { items: rows.map(toItem), total: count?.n ?? rows.length };
}

/** Items and first amounts per sender or category, per month. */
export async function totals(opts: { by: 'sender' | 'category'; months: number; category?: string; sender?: string }, now = new Date()): Promise<TotalRow[]> {
  const key = opts.by === 'sender' ? sql<string>`coalesce(${sourceBacklog.senderDomain}, '(no sender)')` : sql<string>`coalesce(${sourceBacklog.category}, 'other')`;
  const month = sql<string>`to_char(${sourceBacklog.observedAt} AT TIME ZONE 'UTC', 'YYYY-MM')`;
  // Core writes `minor` as an integer; anything else counts as nothing rather than failing the cast.
  const first = sql`${sourceBacklog.facts}->'amounts'->0`;
  const minor = sql<number>`coalesce(sum(CASE WHEN ${first}->>'minor' ~ '^-?[0-9]{1,12}$' THEN (${first}->>'minor')::bigint ELSE 0 END), 0)::float8`;
  const currency = sql<string | null>`${first}->>'currency'`;
  const rows = await db
    .select({ key, month, items: sql<number>`count(*)::int`, minor, currency })
    .from(sourceBacklog)
    .where(
      and(
        read(),
        gte(sourceBacklog.observedAt, new Date(now.getTime() - opts.months * 31 * 86_400_000)),
        opts.category ? eq(sourceBacklog.category, opts.category) : undefined,
        opts.sender ? ilike(sourceBacklog.senderDomain, likeTerm(opts.sender)) : undefined,
      ),
    )
    .groupBy(key, month, currency)
    .orderBy(desc(sql`count(*)`))
    .limit(2000);
  return rows.map((r) => ({ key: String(r.key).slice(0, 80), month: r.month, items: r.items, minor: Number(r.minor) || 0, currency: /^[A-Z]{3}$/.test(r.currency ?? '') ? r.currency : null }));
}

/** The think loop's `backlog` tool. */
export async function backlogTool(args: Record<string, unknown>, now = new Date()): Promise<string> {
  const mode = args.mode === 'search' || args.mode === 'totals' ? args.mode : 'due';
  const category = isCategory(args.category) ? args.category : undefined;
  const sender = typeof args.sender === 'string' && args.sender.trim() ? args.sender.trim().slice(0, 80) : undefined;
  if (mode === 'due') {
    return dueText(await dueItems({ daysAhead: clampInt(args.daysAhead, 1, 120, 30), limit: 30 }, now), utcDay(now));
  }
  if (mode === 'search') {
    const query = typeof args.query === 'string' ? args.query.trim().slice(0, 80) : '';
    if (!query && !category && !sender) return 'search needs a query, a category or a sender.';
    const { items, total } = await searchItems({ query: query || undefined, category, sender, daysBack: clampInt(args.daysBack, 1, 400, 90), limit: 20 }, now);
    return searchText(items, total);
  }
  const by = args.by === 'category' ? 'category' : 'sender';
  return totalsText(await totals({ by, months: clampInt(args.months, 1, 13, 6), category, sender }, now), by);
}

// ── The drain ───────────────────────────────────────────────────────────────

export type Consideration = 'note' | 'nothing' | 'aggregate';

export async function markConsidered(ids: string[], consideration: Consideration, now = new Date(), thoughtId: string | null = null): Promise<void> {
  for (let i = 0; i < ids.length; i += 200) {
    await db
      .update(sourceBacklog)
      .set({ consideredAt: now, consideration, ...(thoughtId ? { thoughtId } : {}) })
      .where(and(owner(), inArray(sourceBacklog.id, ids.slice(i, i + 200))));
  }
}

// ── The back catalogue ──────────────────────────────────────────────────────

/**
 * When the drain began to SEE its cards. Until then they were gathered and
 * never put in the message (`think/run.ts` `openingMessage`), so every
 * 'nothing' from before it was said without looking (John, 2026-12-25:
 * "daydream should review the back catalogue"). Set once, by the first drain
 * that runs with this code.
 */
const SEEING_SINCE_KEY = 'daydream.mail.seeing_since';

/**
 * `begin`: the drain, which starts the clock. Once: whoever writes it first is
 * right, and it is read from the table and not this process's copy, or a second
 * process would start it again and owe a second look to everything since. A
 * page only asks, and until there is one the answer is this minute.
 */
export async function seeingSince(now: Date, begin: boolean): Promise<Date> {
  if (begin) await db.insert(appSettings).values({ key: SEEING_SINCE_KEY, value: now.toISOString() }).onConflictDoNothing();
  const [row] = await db.select({ value: appSettings.value }).from(appSettings).where(eq(appSettings.key, SEEING_SINCE_KEY)).limit(1);
  const at = typeof row?.value === 'string' ? Date.parse(row.value) : NaN;
  return Number.isNaN(at) ? now : new Date(at);
}

const unseen = (since: Date) =>
  and(eq(sourceBacklog.consideration, 'nothing'), lt(sourceBacklog.consideredAt, since), sql`${sourceBacklog.facts} ->> 'doneAt' IS NULL`);

/** Rows of each kind read to rank. More than there has ever been of either. */
const QUEUE_MAX = 5000;

export interface QueueRow {
  item: BacklogItem;
  rank: Ranked;
  /** Passed over unseen before, and owed a look. */
  older: boolean;
  /** Short on time: a note about it may go to his phone. */
  critical: boolean;
}

export interface Queue {
  /** Best first, one for each matter (`repeats.ts`). */
  rows: QueueRow[];
  /** By row, the older ones on the same matter. They are filed once it has been looked at. */
  repeats: Map<string, string[]>;
  fresh: number;
  older: number;
  /** Rows not worth a look by themselves (`worthALook`, or routine feedback after a trip): searchable, and never put to a model. */
  file: string[];
}

/**
 * Everything waiting for a look, ranked (`rank.ts`): new rows and the back
 * catalogue in ONE queue, so a renewal next week from last year's email goes
 * before this week's receipt, and last year's receipt goes last. A new row has
 * to be worth a look; an older one is owed one whatever its age. Routine
 * feedback on a finished journey is filed, new or old.
 * `begin`: a look is about to be given (`seeingSince`).
 */
export async function loadQueue(now = new Date(), begin = false): Promise<Queue> {
  const since = await seeingSince(now, begin);
  const [freshRows, olderRows, travel] = await Promise.all([
    db.select(COLUMNS).from(sourceBacklog).where(and(read(), isNull(sourceBacklog.consideredAt))).orderBy(desc(sourceBacklog.observedAt)).limit(QUEUE_MAX),
    db.select(COLUMNS).from(sourceBacklog).where(and(read(), unseen(since))).orderBy(desc(sourceBacklog.observedAt)).limit(QUEUE_MAX),
    travelBookings(now),
  ]);
  const routine = new Set(routineIds(travel));
  const worthIt = (i: BacklogItem) => !routine.has(i.id) && worthALook(i, now);
  const row = (older: boolean) => (item: BacklogItem): QueueRow => ({ item, older, rank: rankItem(item, now), critical: timeCritical(item, now) });
  const fresh = freshRows.map(toItem);
  const worth = fresh.filter(worthIt);
  const passed = olderRows.map(toItem);
  const { rows, repeats } = newestOfEach(inOrder([...worth.map(row(false)), ...passed.filter((i) => !routine.has(i.id)).map(row(true))]), (r) => r.item);
  const older = rows.filter((r) => r.older).length;
  return {
    rows,
    repeats,
    fresh: rows.length - older,
    older,
    file: [...fresh.filter((i) => !worthIt(i)), ...passed.filter((i) => routine.has(i.id))].map((i) => i.id),
  };
}

// ── The room ────────────────────────────────────────────────────────────────

export interface RoomItem {
  id: string;
  source: BacklogSource;
  sourceLabel: string;
  day: string;
  from: string;
  category: string;
  summary: string;
  todo: string | null;
  by: string | null;
  overdue: boolean;
  amount: { minor: number; currency: string } | null;
  href: string | null;
  consideration: string | null;
}

export interface RoomNote {
  id: string;
  title: string;
  body: string;
  day: string;
  status: string;
  items: number;
}

export interface MailRoomData {
  deck: MailRoomDeck;
  notes: RoomNote[];
  recent: RoomItem[];
}

function roomItem(i: BacklogItem, today: string): RoomItem {
  const by = i.actionBy ?? i.facts?.action?.by ?? null;
  const a = i.facts?.amounts[0] ?? null;
  return {
    id: i.id,
    source: i.source,
    sourceLabel: SOURCE_LABEL[i.source],
    day: i.observedAt.slice(0, 10),
    from: i.facts?.parties[0]?.name || i.senderDomain || SOURCE_LABEL[i.source],
    category: i.category ?? 'other',
    summary: i.facts?.summary ?? '',
    todo: i.facts?.action?.what ?? i.facts?.asks.find((x) => x.waitingOn === 'me')?.what ?? null,
    by,
    overdue: !!by && by < today,
    amount: a ? { minor: a.minor, currency: a.currency } : null,
    href: sourceHref(i),
    consideration: i.consideration,
  };
}

export async function mailRoomData(now = new Date()): Promise<MailRoomData> {
  const today = utcDay(now);
  const [counts, recentRows, noteRows, backfill, lastRun, todayCount] = await Promise.all([
    db
      .select({
        source: sourceBacklog.source,
        total: sql<number>`count(*)::int`,
        waiting: sql<number>`count(*) FILTER (WHERE ${sourceBacklog.state} = 'queued')::int`,
        read: sql<number>`count(*) FILTER (WHERE ${sourceBacklog.state} = 'extracted')::int`,
        failed: sql<number>`count(*) FILTER (WHERE ${sourceBacklog.state} = 'failed')::int`,
      })
      .from(sourceBacklog)
      .where(owner())
      .groupBy(sourceBacklog.source),
    db
      .select(COLUMNS)
      .from(sourceBacklog)
      .where(and(read(), sql`${sourceBacklog.kind} IS DISTINCT FROM 'bulk'`, sql`${sourceBacklog.model} IS DISTINCT FROM 'code'`))
      .orderBy(desc(sourceBacklog.observedAt))
      .limit(40),
    db
      .select({
        id: daydreamThoughts.id,
        title: daydreamThoughts.title,
        narrative: daydreamThoughts.narrative,
        status: daydreamThoughts.status,
        createdAt: daydreamThoughts.createdAt,
        items: sql<number>`count(${sourceBacklog.id})::int`,
      })
      .from(sourceBacklog)
      .innerJoin(daydreamThoughts, eq(daydreamThoughts.id, sourceBacklog.thoughtId))
      .where(and(owner(), gte(daydreamThoughts.createdAt, new Date(now.getTime() - 30 * 86_400_000)), sql`${daydreamThoughts.status} <> 'dismissed'`,
          // Held back for a reason of the loop's own (the room, the cap, no step) — not one the audit refused.
          sql`(${daydreamThoughts.status} <> 'suppressed' OR ${daydreamThoughts.suppressedReason} LIKE 'room:%' OR ${daydreamThoughts.suppressedReason} LIKE 'feed_only%' OR ${daydreamThoughts.suppressedReason} LIKE 'notify:%')`))
      .groupBy(daydreamThoughts.id)
      .orderBy(desc(daydreamThoughts.createdAt))
      .limit(30),
    getSetting('backlog.backfill').catch(() => null),
    getSetting('backlog.last_run').catch(() => null),
    getSetting('backlog.today').catch(() => null),
  ]);

  const bySource = new Map(counts.map((c) => [c.source, c]));
  const sum = (k: 'waiting' | 'read' | 'failed') => counts.reduce((n, c) => n + c[k], 0);
  return {
    deck: {
      read: sum('read'),
      waiting: sum('waiting'),
      failed: sum('failed'),
      sources: BACKLOG_SOURCES.map((s) => ({ source: s, label: SOURCE_LABEL[s], total: bySource.get(s)?.total ?? 0, waiting: bySource.get(s)?.waiting ?? 0 })),
      backfill: readBackfill(backfill),
      today: readToday(todayCount, today),
      lastRun: readLastRun(lastRun),
    },
    notes: noteRows.map((n) => ({ id: n.id, title: n.title, body: n.narrative ?? '', day: n.createdAt.toISOString().slice(0, 10), status: n.status, items: n.items })),
    recent: recentRows.map(toItem).map((i) => roomItem(i, today)),
  };
}

// ── The room's travel view ──────────────────────────────────────────────────

export interface TravelRow extends RoomItem {
  type: TravelType | null;
  suppressed: boolean;
}

export interface TravelRoomData {
  open: TravelRow[];
  bookings: Array<{ ref: string; from: string; complete: boolean; returnDate: string | null; returnUnclear: boolean; suppressed: number; messages: TravelRow[] }>;
  loose: TravelRow[];
  looseTotal: number;
}

/** Rows shown of travel mail with no single booking reference, newest first. */
const LOOSE_SHOWN = 60;

export async function travelRoomData(now = new Date()): Promise<TravelRoomData> {
  const today = utcDay(now);
  const [mail, due] = await Promise.all([travelBookings(now), dueItems({ daysAhead: 60, limit: 200 }, now)]);
  const row = (m: TravelMessage): TravelRow => ({ ...roomItem(m.item, today), type: m.type, suppressed: m.suppressed });
  return {
    open: actionable(mail, new Set(due.map((i) => i.id))).map(row),
    bookings: mail.bookings.map((b) => {
      const messages = b.messages.map(row);
      return { ...b, from: messages[0].from, suppressed: messages.filter((m) => m.suppressed).length, messages };
    }),
    loose: mail.loose.slice(0, LOOSE_SHOWN).map(row),
    looseTotal: mail.loose.length,
  };
}
