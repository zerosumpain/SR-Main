// src/lib/brain/roundup.server.ts
//
// Reading what the week held, keeping Sunday's round-up where the feed can show
// it, and the two lines the view says between visits: what has been done since
// he last looked, and how much is held for Sunday. No model call.

import { and, desc, eq, gte, isNull, like, sql } from 'drizzle-orm';
import { db } from '$lib/db';
import { appSettings, daydreamThoughts, jkaiAct, jkaiAmbitionLog, jkaiPlan, jkaiRun } from '$lib/db/schema';
import { MAIL_ROOM_REASON } from '$lib/daydream/mail-room';
import { noteHref } from '$lib/daydream/think/notes';
import { DEFAULT_SUBJECT } from '$lib/daydream/types';
import { asksForHim, type Ambition } from './ambitions';
import { ROUNDUP_KEY, roundUp, type AimWeek, type HeldNote, type RoundUp } from './roundup';

const WEEK_MS = 7 * 86_400_000;
export const SEEN_KEY = 'jkai.seen';
/** A visit within this of the last one is the same visit. */
const SEEN_AGAIN_MS = 10 * 60_000;

/** Read straight from the table: `getSetting`'s cache is per process. */
async function readSetting<T>(key: string): Promise<T | null> {
  const [row] = await db.select({ value: appSettings.value }).from(appSettings).where(eq(appSettings.key, key)).limit(1);
  return (row?.value as T | undefined) ?? null;
}

async function writeSetting(key: string, value: unknown): Promise<void> {
  await db
    .insert(appSettings)
    .values({ key, value })
    .onConflictDoUpdate({ target: appSettings.key, set: { value, updatedAt: new Date() } });
}

export const loadRoundUp = (): Promise<RoundUp | null> => readSetting<RoundUp>(ROUNDUP_KEY);
export const keepRoundUp = (r: RoundUp): Promise<void> => writeSetting(ROUNDUP_KEY, r);

/** One put together this lately is tonight's, still to be sent. */
const TONIGHT_MS = 12 * 3_600_000;

/** What the next round-up counts from: the last one, never more than a week back. */
async function roundUpSince(now: Date): Promise<Date> {
  const last = Date.parse((await loadRoundUp())?.at ?? '');
  return new Date(Math.max(now.getTime() - WEEK_MS, Number.isFinite(last) ? last : 0));
}

const thinkSince = (since: Date) =>
  and(sql`${daydreamThoughts.kind} like 'think\\_%'`, eq(daydreamThoughts.subject, DEFAULT_SUBJECT), eq(daydreamThoughts.status, 'suppressed'), isNull(daydreamThoughts.feedback), gte(daydreamThoughts.createdAt, since));
/** Held: kept from interrupting, and on the feed. */
const HELD = like(daydreamThoughts.suppressedReason, 'feed_only:%');

export async function heldCount(now = new Date()): Promise<number> {
  const [row] = await db
    .select({ n: sql<number>`count(*)::int` })
    .from(daydreamThoughts)
    .where(and(thinkSince(await roundUpSince(now)), HELD));
  return row?.n ?? 0;
}

async function weekOf(a: Ambition, since: Date): Promise<AimWeek> {
  const [log, acts, plans] = await Promise.all([
    db.select({ kind: jkaiAmbitionLog.kind, text: jkaiAmbitionLog.text }).from(jkaiAmbitionLog).where(and(eq(jkaiAmbitionLog.ambitionId, a.id), gte(jkaiAmbitionLog.at, since))).orderBy(desc(jkaiAmbitionLog.at), desc(jkaiAmbitionLog.id)).limit(200),
    db.select({ said: jkaiAct.said, tool: jkaiAct.tool }).from(jkaiAct).where(and(eq(jkaiAct.ambitionId, a.id), eq(jkaiAct.state, 'done'), isNull(jkaiAct.undoneAt), gte(jkaiAct.at, since))).orderBy(desc(jkaiAct.at)).limit(50),
    db.select({ title: jkaiPlan.title, state: jkaiPlan.state, endedAt: jkaiPlan.endedAt }).from(jkaiPlan).where(eq(jkaiPlan.ambitionId, a.id)).orderBy(desc(jkaiPlan.createdAt)).limit(30),
  ]);
  return {
    id: a.id,
    words: a.words,
    moved: log.find((e) => ['measure', 'found', 'state'].includes(e.kind))?.text ?? null,
    looks: log.filter((e) => e.kind === 'look').length,
    done: [...plans.filter((p) => p.state === 'done' && p.endedAt && p.endedAt >= since).map((p) => `Finished: ${p.title}`), ...acts.map((x) => x.said || x.tool.replace(/_/g, ' '))],
    needs: [
      ...asksForHim(a).map((q) => q.text),
      ...plans.filter((p) => p.state === 'offered').map((p) => `A yes or a no to “${p.title}”`),
      ...plans.filter((p) => p.state === 'waiting').map((p) => `“${p.title}” is waiting for you`),
    ],
  };
}

/** Put together the round-up for these ambitions. `site`: the site's own week, as lines. */
export async function gatherRoundUp(aims: readonly Ambition[], now: Date, site: readonly string[]): Promise<RoundUp> {
  // When the push did not go it is put together again, and must not come out empty for having been kept.
  const last = await roundUpSince(now);
  const since = now.getTime() - last.getTime() < TONIGHT_MS ? new Date(now.getTime() - WEEK_MS) : last;
  const [weeks, rows, [mail]] = await Promise.all([
    Promise.all(aims.map((a) => weekOf(a, new Date(now.getTime() - WEEK_MS)))),
    db
      .select({ id: daydreamThoughts.id, title: daydreamThoughts.title, ambitionId: daydreamThoughts.ambitionId, score: daydreamThoughts.score })
      .from(daydreamThoughts)
      .where(and(thinkSince(since), HELD))
      .orderBy(desc(daydreamThoughts.createdAt))
      .limit(200),
    db
      .select({ n: sql<number>`count(*)::int` })
      .from(daydreamThoughts)
      .where(and(thinkSince(since), eq(daydreamThoughts.suppressedReason, MAIL_ROOM_REASON))),
  ]);
  const held: HeldNote[] = rows.map((r) => ({ ...r, href: noteHref(r.id) }));
  return roundUp({ at: now.toISOString(), weeks, held, mail: mail?.n ?? 0, site });
}

// ── Since he last looked ────────────────────────────────────────────────────

interface Seen {
  at: string;
  /** The visit before that one: what "since you last looked" counts from. */
  before: string | null;
}

/** He is looking now. At most once every ten minutes. */
export async function stampSeen(now = new Date()): Promise<void> {
  const was = await readSetting<Seen>(SEEN_KEY);
  const last = Date.parse(was?.at ?? '');
  if (now.getTime() - last < SEEN_AGAIN_MS) return;
  await writeSetting(SEEN_KEY, { at: now.toISOString(), before: was?.at ?? null } satisfies Seen);
}

const count = (n: number, one: string, many: string): string => `${n} ${n === 1 ? one : many}`;

/** The two lines. Counts only: no titles or subjects. */
export async function sinceLines(now = new Date()): Promise<Array<{ label: string; text: string }>> {
  const since = Date.parse((await readSetting<Seen>(SEEN_KEY))?.before ?? '');
  const lines: Array<{ label: string; text: string }> = [];
  if (Number.isFinite(since)) {
    const from = new Date(since);
    const [[acts], [runs]] = await Promise.all([
      db.select({ n: sql<number>`count(*)::int` }).from(jkaiAct).where(and(eq(jkaiAct.state, 'done'), isNull(jkaiAct.undoneAt), gte(jkaiAct.at, from))),
      db.select({ n: sql<number>`count(*)::int` }).from(jkaiRun).where(and(eq(jkaiRun.state, 'done'), gte(jkaiRun.endedAt, from))),
    ]);
    const done = [
      ...(acts?.n ? [`${count(acts.n, 'thing', 'things')} done for you`] : []),
      ...(runs?.n ? [`${count(runs.n, 'piece', 'pieces')} of work finished`] : []),
    ];
    if (done.length) lines.push({ label: 'Done since you last looked', text: done.join(', ') });
  }
  const held = await heldCount(now);
  if (held) lines.push({ label: 'Held for Sunday', text: count(held, 'note', 'notes') });
  return lines;
}
