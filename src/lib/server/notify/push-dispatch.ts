/**
 * The owner's alert ledger, pushed.
 *
 * `notification_events` is written by more than one process: `notifyOwner` in
 * this app, and SR-Jkai-Core's copy of it — which is where a chat turn waiting
 * on a plan, a confirmation or a question raises its alert. They share the
 * database, not a process, so the push is driven from the LEDGER: every few
 * seconds this takes the rows routed to the phone that nobody has pushed, and
 * pushes them.
 *
 * A row the owner's level does not hear (`tier`, `push-devices`) counts as
 * delivered too: it is stamped and stays in the inbox, and is not raised.
 *
 * Each row is CLAIMED with a conditional update before it is sent, so two
 * processes running this (or a kick racing the timer) push it once. A push
 * Apple accepted for at least one of the owner's phones stamps `nativeAt`,
 * which is what takes it off the app's pull queue — it has been delivered, and
 * raising it again on the next background refresh would be a duplicate. A push
 * that reached no phone (none registered, Apple down) leaves `nativeAt` null,
 * and the pull delivers it as it always did. Pull is the floor; push is faster.
 *
 * Only rows younger than FRESH_MS are taken: a deploy that was down for an
 * hour must not ring the phone with an hour of backlog, which the pull already
 * delivers quietly.
 */

import { and, asc, eq, gt, isNull, sql } from 'drizzle-orm';
import { db } from '$lib/db';
import { notificationEvents } from '$lib/db/schema';
import { isApnsConfigured, type InterruptionLevel, type NotifyLevel, type PushMessage } from '../apns';
import { pushToOwner, type PushOutcome } from '../push-devices';

const DEFAULT_POLL_MS = 3_000;
const FRESH_MS = 30 * 60_000;
const BATCH = 20;

/** The chat gates a notification can answer, and the app category for each. */
const GATES = new Set(['confirm', 'plan', 'clarify']);

/**
 * Whether a gate's push must be VIEW-ONLY on a phone that cannot prove a yes:
 * no Approve on the lock screen.
 *
 * Destructive and commission confirms were the website's to answer (overhaul
 * plan 2026-10-28, decision 1) because a paired phone could not show who was
 * holding it. Since 2026-12-22 a phone can register a Face ID key, and such a
 * phone gets the buttons for every confirm (`forProvenPhone`); this is the rule
 * for the others, an older build among them. `notifyGate` carries the gate's
 * `lane` and `effect` in `data`. Fails CLOSED: a confirm keeps its buttons only
 * when it says it is a light `mutates` confirm outside the commission lane.
 * Plan and clarify gates keep theirs unless they ride the commission lane.
 */
export function isViewOnlyGate(gate: string, data: Record<string, unknown>): boolean {
  if (data.lane === 'commission') return true;
  if (gate !== 'confirm') return false;
  // 'mutate' is the contract's word (manifest M0); 'mutates' was this file's.
  return data.effect !== 'mutate' && data.effect !== 'mutates';
}

const VIEW_ONLY_PREFIX = 'Answer this on the website, or update the app.';

type LedgerRow = Pick<
  typeof notificationEvents.$inferSelect,
  'id' | 'category' | 'title' | 'body' | 'url' | 'severity' | 'data'
>;

function str(value: unknown): string | undefined {
  return typeof value === 'string' && value ? value : undefined;
}

/** A chat turn waiting on an answer, with what the app needs to give it one. */
function gateMessage(row: LedgerRow, gate: string, data: Record<string, unknown>): PushMessage {
  const userInfo: Record<string, string> = { id: row.id, category: row.category };
  if (row.url) userInfo.url = row.url;
  // `whole`: the alert says everything the card does, so the app may ask for
  // Face ID at once. A phone that hides details is never sent it (`privatePush`).
  for (const key of ['gate', 'jobId', 'planId', 'confirmId', 'clarifyId', 'questionId', 'conversationId', 'whole']) {
    const v = str(data[key]);
    if (v) userInfo[key] = v;
  }
  return {
    title: row.title,
    body: row.body,
    // The turn is stalled until somebody answers: heard on every level.
    tier: 'minimal',
    category: `sr.gate.${gate}`,
    threadId: 'chat',
    level: 'time-sensitive',
    relevance: 1,
    collapseId: row.id,
    userInfo,
    // Nobody can answer a gate the turn has already given up on.
    ttlSeconds: 30 * 60,
  };
}

/**
 * The push for one ledger row. PURE.
 *
 * - A chat turn stopped at a gate wears `sr.gate.<gate>` — Approve and Reject
 *   buttons, or a reply field — and carries the ids the app answers it with.
 *   It is TIME-SENSITIVE: the turn is stalled until somebody answers.
 * - A destructive or commission confirm is that ONLY on a phone that can prove
 *   a yes (`forProvenPhone`). On any other it is VIEW-ONLY (`isViewOnlyGate`):
 *   it wears `sr.alert`, says where to answer, and carries no gate ids.
 * - A turn stopped for a KEY wears `sr.alert` with its ids: it is typed in the
 *   app, never on a lock screen.
 * - A lapsed connection wears `sr.connections` (no buttons; see the app).
 * - Everything else wears `sr.alert`, like the app's own local notifications,
 *   `active` at alert severity and `passive` below it.
 */
export function messageFor(row: LedgerRow): PushMessage {
  const data = (row.data ?? {}) as Record<string, unknown>;
  const gate = str(data.gate);
  const userInfo: Record<string, string> = { id: row.id, category: row.category };
  if (row.url) userInfo.url = row.url;
  const commissionId = data.destination === 'daydream_commission' && data.schemaVersion === 1 ? str(data.commissionId) : undefined;
  if (commissionId) userInfo.commissionId = commissionId;

  if (gate && GATES.has(gate) && str(data.jobId) && isViewOnlyGate(gate, data)) {
    // `sr.alert`, a category the app already registers, with no gate ids: a tap
    // opens the chat tab and nothing on the notification can answer the turn.
    // A new category would need an app release and a noise budget (decision 16).
    const conversationId = str(data.conversationId);
    if (conversationId) userInfo.conversationId = conversationId;
    userInfo.viewOnly = '1';
    return {
      // Confirms only: a plan is approved from the lock screen without Face ID,
      // so one on the commission lane stays view-only everywhere.
      ...(gate === 'confirm' ? { forProvenPhone: gateMessage(row, gate, data) } : {}),
      title: row.title,
      body: `${VIEW_ONLY_PREFIX} ${row.body}`.trim(),
      tier: 'minimal',
      category: 'sr.alert',
      threadId: 'chat',
      level: 'time-sensitive',
      relevance: 1,
      collapseId: row.id,
      userInfo,
      ttlSeconds: 30 * 60,
    };
  }

  if (gate && GATES.has(gate) && str(data.jobId)) return gateMessage(row, gate, data);

  // jkai has stopped for a key. Nothing on a lock screen can type one, so there
  // are no buttons and no category an older app would not know: a tap opens the
  // thread, where the form is. The ids let a newer app open the form itself.
  if (gate === 'secret' && str(data.jobId)) {
    for (const key of ['gate', 'jobId', 'requestId', 'conversationId']) {
      const v = str(data[key]);
      if (v) userInfo[key] = v;
    }
    return {
      title: row.title,
      body: row.body,
      tier: 'minimal',
      category: 'sr.alert',
      threadId: 'chat',
      level: 'time-sensitive',
      relevance: 1,
      collapseId: row.id,
      userInfo,
      ttlSeconds: 30 * 60,
    };
  }

  // "Reply ready" (overhaul slice 8, the one new push on by default, decision
  // 16): a turn started on the phone finished while the phone was away. Plain
  // text, no buttons (still no sending from a locked phone), grouped per
  // thread so a busy conversation stacks rather than floods, and the thread id
  // rides along so a tap opens that thread. Core raises it under its budget.
  const replyConversation = row.category === 'chat' && (data.kind === 'reply' || data.kind === 'stopped') ? str(data.conversationId) : undefined;
  if (replyConversation) {
    userInfo.conversationId = replyConversation;
    return {
      title: row.title,
      body: row.body,
      tier: 'normal',
      category: 'sr.alert',
      threadId: `chat:${replyConversation}`,
      level: 'active',
      relevance: 0.6,
      collapseId: row.id,
      userInfo,
    };
  }

  // Attachments SR-Jkai-Core's mail rules filed into /drive (build map §2.5).
  // `sr.alert` because the app already registers it — a `sr.drive` category
  // would need an app release first. One email's files group under one
  // thread. The app routes on `url` ALONE (`sr://drive?space=&folder=&file=`):
  // with private pushes on, only `category` and `url` survive, so `fileId` and
  // `folder` here are conveniences, never the route.
  if (row.category === 'drive') {
    const fileIds = Array.isArray(data.fileIds) ? data.fileIds.filter((v): v is string => typeof v === 'string' && !!v) : [];
    const fileId = str(data.fileId) ?? (fileIds.length === 1 ? fileIds[0] : undefined);
    if (fileId) userInfo.fileId = fileId;
    const folder = str(data.folder);
    if (folder) userInfo.folder = folder;
    const loudDrive = row.severity === 'alert';
    return {
      title: row.title,
      body: row.body,
      tier: loudDrive ? 'normal' : 'verbose',
      category: 'sr.alert',
      threadId: 'drive',
      level: loudDrive ? 'active' : 'passive',
      relevance: loudDrive ? 0.8 : 0.4,
      collapseId: row.id,
      userInfo,
    };
  }

  // Wildmind ($lib/wildmind/watch). A death is an ordinary alert. The day's
  // discovery is information, and the one piece of it the owner asked to hear
  // at every level (22 December 2026): at most one a day, and `passive`, so it
  // makes no sound and lights no screen.
  const valley = row.category === 'wildmind' ? str(data.kind) : undefined;
  if (valley) userInfo.kind = valley;

  const connections = row.category === 'connections';
  // A reminder exists to ring at the time it was set for. Raised as `info` it
  // was heard on Verbose alone, and the default level is Minimal: all eight set
  // between 18 November and 20 December 2026 were stamped sent and made no sound.
  const reminder = row.category === 'reminder';
  // Money or a deadline inside 48 hours, or something of his to use in the shop he
  // is standing in (`$lib/daydream/think/ring.ts`): the only daydream notes that
  // may make a sound.
  const deadline = row.category === 'daydream' && (data.ring === 'deadline' || data.ring === 'here');
  const loud = row.severity === 'alert' || connections || reminder || deadline;
  const level: InterruptionLevel = loud ? 'active' : 'passive';
  // A commissioned build's stage push (`$lib/jkai/delivery-push`): the build
  // and its links ride along so a tap can open the build, and one build's
  // pushes group under one thread on the lock screen.
  const buildId = data.kind === 'delivery' ? str(data.buildId) : undefined;
  if (buildId) {
    userInfo.buildId = buildId;
    for (const key of ['prUrl', 'previewUrl', 'conversationId']) {
      const v = str(data[key]);
      if (v) userInfo[key] = v;
    }
  }
  return {
    title: row.title,
    body: row.body,
    tier: valley === 'discovery' || reminder || deadline ? 'minimal' : tierFor(row.severity, connections),
    category: connections ? 'sr.connections' : 'sr.alert',
    threadId: commissionId ? `commission:${commissionId}` : buildId ? `delivery:${buildId}` : row.category,
    level,
    relevance: connections ? 1 : loud ? 0.8 : 0.2,
    collapseId: row.id,
    userInfo,
  };
}

/**
 * Which setting hears an ordinary ledger row. PURE.
 *
 * Something is wrong or lapsed and only the owner can put it right (`alert`,
 * a connection) reaches every level; a warning needs Normal; the day's
 * information (briefings, readiness, what a build or a daydream did) needs
 * Verbose. All of it is still in the app's inbox whatever the level.
 *
 * A reminder, and a daydream note with a deadline inside 48 hours, also reach
 * every level; `messageFor` says so.
 */
export function tierFor(severity: string, connections = false): NotifyLevel {
  if (connections || severity === 'alert') return 'minimal';
  return severity === 'warn' ? 'normal' : 'verbose';
}

/**
 * What became of a push, kept on the ledger row as `data.heard`. PURE.
 *
 * `nativeAt` says the row is dealt with, and a row the owner's level mutes is
 * dealt with too. Read as "delivered", that hid 185 silent pushes for six
 * weeks. This says which it was: `rang` made a sound, `quiet` arrived without
 * one, `muted` was never shown.
 */
export type Heard = 'rang' | 'quiet' | 'muted';
export function heardAs(outcome: Pick<PushOutcome, 'sent' | 'muted'>, level: InterruptionLevel | undefined): Heard | null {
  if (outcome.sent > 0) return level === 'passive' ? 'quiet' : 'rang';
  return outcome.muted > 0 ? 'muted' : null;
}

export interface DispatchDeps {
  push?: (message: PushMessage) => Promise<PushOutcome>;
  now?: Date;
}

/** One pass: claim, push, stamp. Returns how many rows it pushed. Never throws. */
export async function dispatchPending(deps: DispatchDeps = {}): Promise<number> {
  const push = deps.push ?? ((m: PushMessage) => pushToOwner(m));
  const now = deps.now ?? new Date();
  try {
    const rows = await db
      .select({
        id: notificationEvents.id,
        category: notificationEvents.category,
        title: notificationEvents.title,
        body: notificationEvents.body,
        url: notificationEvents.url,
        severity: notificationEvents.severity,
        data: notificationEvents.data,
      })
      .from(notificationEvents)
      .where(
        and(
          isNull(notificationEvents.nativeAt),
          isNull(notificationEvents.pushedAt),
          gt(notificationEvents.createdAt, new Date(now.getTime() - FRESH_MS)),
        ),
      )
      .orderBy(asc(notificationEvents.createdAt))
      .limit(BATCH);

    let pushed = 0;
    for (const row of rows) {
      const claimed = await db
        .update(notificationEvents)
        .set({ pushedAt: new Date() })
        .where(and(eq(notificationEvents.id, row.id), isNull(notificationEvents.pushedAt)))
        .returning({ id: notificationEvents.id });
      if (!claimed.length) continue;
      const message = messageFor(row);
      const outcome = await push(message);
      if (outcome.reached.size > 0) {
        pushed++;
        const heard = heardAs(outcome, message.level);
        await db
          .update(notificationEvents)
          .set({
            nativeAt: new Date(),
            ...(heard ? { data: sql`coalesce(${notificationEvents.data}, '{}'::jsonb) || jsonb_build_object('heard', ${heard}::text)` } : {}),
          })
          .where(and(eq(notificationEvents.id, row.id), isNull(notificationEvents.nativeAt)));
      }
    }
    return pushed;
  } catch (error) {
    console.error('[push-dispatch] pass failed:', (error as Error).message);
    return 0;
  }
}

let timer: ReturnType<typeof setInterval> | undefined;
let busy = false;
let again = false;

/** Run a pass now, or straight after the one in flight. */
export function kickPushDispatch(): void {
  if (!isApnsConfigured()) return;
  if (busy) {
    again = true;
    return;
  }
  busy = true;
  void (async () => {
    try {
      do {
        again = false;
        await dispatchPending();
      } while (again);
    } finally {
      busy = false;
    }
  })();
}

export function startPushDispatch(): void {
  if (timer) return;
  if (!isApnsConfigured()) {
    console.log('[push-dispatch] APNS_* is not set — alerts stay pull-only');
    return;
  }
  const raw = parseInt(process.env.NATIVE_PUSH_POLL_MS || '', 10);
  const ms = Number.isFinite(raw) && raw >= 500 ? raw : DEFAULT_POLL_MS;
  console.log(`[push-dispatch] pushing the owner's alerts every ${ms}ms`);
  timer = setInterval(kickPushDispatch, ms);
  timer.unref?.();
}

export function stopPushDispatch(): void {
  if (timer) clearInterval(timer);
  timer = undefined;
}
