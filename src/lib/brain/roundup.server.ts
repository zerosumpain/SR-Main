// src/lib/brain/roundup.server.ts
//
// Reading what the week held, keeping Sunday's round-up where the feed can show
// it, and the two lines the view says between visits: what has been done since
// he last looked, and how much is held for Sunday. No model call.

import { and, desc, eq, gte, inArray, isNull, like, lt, or, sql } from 'drizzle-orm';
import { db } from '$lib/db';
import { appSettings, daydreamThoughts, jkaiAct, jkaiAmbitionLog, jkaiPlan, jkaiPlanStep } from '$lib/db/schema';
import { MAIL_ROOM_REASON } from '$lib/daydream/mail-room';
import { readThinking } from '$lib/daydream/proposals/proposal';
import { noteHref } from '$lib/daydream/think/notes';
import { DEFAULT_SUBJECT } from '$lib/daydream/types';
import { asksForHim, type Ambition } from './ambitions';
import { actsDone } from './acts.server';
import type { PlanDetail } from './grant.server';
import type { BrainView } from './types';
import { ROUNDUP_KEY, planLines, roundUp, type AimWeek, type HeldNote, type PlanWeek, type RoundUp } from './roundup';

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

/** A Sunday can be missed: on hold, or with the message not going. What was kept for it is in the next one. */
const MOST_BACK_MS = 3 * WEEK_MS;

/** What the next round-up counts from: the last one, or a week when there has not been one. */
async function roundUpSince(now: Date): Promise<Date> {
  const last = await loadRoundUp();
  const at = Date.parse(last?.at ?? '');
  if (!Number.isFinite(at)) return new Date(now.getTime() - WEEK_MS);
  return new Date(Math.max(now.getTime() - MOST_BACK_MS, at));
}

const thinkSince = (since: Date) =>
  and(sql`${daydreamThoughts.kind} like 'think\\_%'`, eq(daydreamThoughts.subject, DEFAULT_SUBJECT), eq(daydreamThoughts.status, 'suppressed'), isNull(daydreamThoughts.feedback), gte(daydreamThoughts.createdAt, since));
/** Held: kept from interrupting, and on the feed. */
const HELD = like(daydreamThoughts.suppressedReason, 'feed_only:%');

const NOTE = { id: daydreamThoughts.id, title: daydreamThoughts.title, ambitionId: daydreamThoughts.ambitionId, score: daydreamThoughts.score };

/** Kept since then, newest first, and any older one that was thought through since: that is news of its own. */
async function heldSince(since: Date): Promise<Array<Omit<HeldNote, 'href'>>> {
  const [kept, older] = await Promise.all([
    db.select(NOTE).from(daydreamThoughts).where(and(thinkSince(since), HELD)).orderBy(desc(daydreamThoughts.createdAt)).limit(200),
    db
      .select({ ...NOTE, actions: daydreamThoughts.proposedActions })
      .from(daydreamThoughts)
      .where(and(thinkSince(new Date(since.getTime() - MOST_BACK_MS)), HELD, lt(daydreamThoughts.createdAt, since), gte(daydreamThoughts.updatedAt, since)))
      .orderBy(desc(daydreamThoughts.createdAt))
      .limit(100),
  ]);
  const ready = older.filter((r) => {
    const t = readThinking(r.actions);
    return t?.state === 'ready' && Date.parse(t.at) >= since.getTime();
  });
  return [...ready.map(({ actions: _actions, ...r }) => r), ...kept];
}

/** What is being kept for the next one. */
export const heldNow = async (now = new Date()): Promise<Array<Omit<HeldNote, 'href'>>> => heldSince(await roundUpSince(now));
export const heldCount = async (now = new Date()): Promise<number> => (await heldNow(now)).length;

type Planned = PlanWeek & { id: string; ambitionId: string | null };

/** Plans that ended this week, and those that want him now. */
async function weekOfPlans(since: Date): Promise<Planned[]> {
  const rows = await db
    .select({
      id: jkaiPlan.id, ambitionId: jkaiPlan.ambitionId, title: jkaiPlan.title, state: jkaiPlan.state, detail: jkaiPlan.detail,
      back: sql<number>`(SELECT count(*)::int FROM ${jkaiAct} WHERE ${jkaiAct.planId} = ${jkaiPlan}.id AND ${jkaiAct.undoneAt} IS NOT NULL)`,
    })
    .from(jkaiPlan)
    .where(or(inArray(jkaiPlan.state, ['offered', 'waiting']), and(inArray(jkaiPlan.state, ['done', 'failed']), gte(jkaiPlan.endedAt, since))))
    .orderBy(desc(jkaiPlan.createdAt))
    .limit(60);
  return rows.map(({ detail, ...p }) => ({ ...p, seen: (detail as PlanDetail).seen === true }));
}

async function weekOf(a: Ambition, since: Date, planned: readonly Planned[]): Promise<AimWeek> {
  const mine = planned.filter((p) => p.ambitionId === a.id);
  const finished = new Set(mine.filter((p) => p.state === 'done').map((p) => p.id));
  const [log, acts] = await Promise.all([
    db.select({ kind: jkaiAmbitionLog.kind, text: jkaiAmbitionLog.text, ref: jkaiAmbitionLog.ref }).from(jkaiAmbitionLog).where(and(eq(jkaiAmbitionLog.ambitionId, a.id), gte(jkaiAmbitionLog.at, since))).orderBy(desc(jkaiAmbitionLog.at), desc(jkaiAmbitionLog.id)).limit(200),
    db.select({ said: jkaiAct.said, tool: jkaiAct.tool, planId: jkaiAct.planId, step: jkaiPlanStep.title }).from(jkaiAct).leftJoin(jkaiPlanStep, eq(jkaiPlanStep.id, jkaiAct.stepId)).where(and(eq(jkaiAct.ambitionId, a.id), eq(jkaiAct.state, 'done'), isNull(jkaiAct.undoneAt), gte(jkaiAct.at, since))).orderBy(desc(jkaiAct.at)).limit(50),
  ]);
  const plans = planLines(mine);
  return {
    id: a.id,
    words: a.words,
    // What became of a plan is said below, from the plan.
    moved: log.find((e) => ['measure', 'found', 'state'].includes(e.kind) && !(e.ref as { planId?: string } | null)?.planId)?.text ?? null,
    looks: log.filter((e) => e.kind === 'look').length,
    done: [...plans.done, ...acts.filter((x) => !finished.has(x.planId ?? '')).map((x) => x.step || x.said || x.tool.replace(/_/g, ' '))],
    needs: [...asksForHim(a).map((q) => q.text), ...plans.needs],
  };
}

/** Put together the round-up for these ambitions. `site`: the site's own week, as lines. */
export async function gatherRoundUp(aims: readonly Ambition[], now: Date, site: readonly string[]): Promise<RoundUp> {
  // When the push did not go it is put together again, and must not come out empty for having been kept.
  const last = await loadRoundUp();
  const again = !!last && now.getTime() - Date.parse(last.at) < TONIGHT_MS;
  const since = again ? new Date(last.from ?? now.getTime() - WEEK_MS) : await roundUpSince(now);
  const week = new Date(now.getTime() - WEEK_MS);
  const planned = await weekOfPlans(week);
  const [weeks, rows, [mail]] = await Promise.all([
    Promise.all(aims.map((a) => weekOf(a, week, planned))),
    heldSince(since),
    db
      .select({ n: sql<number>`count(*)::int` })
      .from(daydreamThoughts)
      .where(and(thinkSince(since), eq(daydreamThoughts.suppressedReason, MAIL_ROOM_REASON))),
  ]);
  const held: HeldNote[] = rows.map((r) => ({ ...r, href: noteHref(r.id) }));
  const other = planned.filter((p) => !aims.some((a) => a.id === p.ambitionId));
  const out = roundUp({ at: now.toISOString(), weeks, plans: other, held, mail: mail?.n ?? 0, site });
  return { ...out, from: since.toISOString() };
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

type Line = BrainView['lines'][number];

/** What it did for him, counted, with the list behind it: since he last looked, or today when that is not known. */
export async function doneLine(now: Date, midnight: Date): Promise<Line | null> {
  const before = Date.parse((await readSetting<Seen>(SEEN_KEY))?.before ?? '');
  const seen = Number.isFinite(before);
  const n = (await actsDone(seen ? new Date(Math.max(before, now.getTime() - MOST_BACK_MS)) : midnight)).filter((a) => !a.undone).length;
  return n ? { label: seen ? 'Done since you last looked' : 'Done today', text: `${count(n, 'thing', 'things')} for you`, href: '/jkai/done' } : null;
}

/** Counted only: no titles or subjects. */
export async function heldLine(now = new Date()): Promise<Line | null> {
  const held = await heldCount(now);
  return held ? { label: 'Held for Sunday', text: count(held, 'note', 'notes'), href: '/jkai/roundup' } : null;
}
