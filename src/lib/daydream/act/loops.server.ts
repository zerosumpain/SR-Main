// src/lib/daydream/act/loops.server.ts
//
// Chasing open loops, and the weekly digest (`loops.ts`). No model call: both
// run from the think activity before its spare-cycle gates, like tracker
// results, so a busy evening does not hold a chase past its date.

import { and, desc, eq, gte, inArray, isNull, sql } from 'drizzle-orm';
import { activeNow } from '$lib/brain/ambitions.server';
import { DONE_REASON, ROUNDUP_REASON, roundUpText } from '$lib/brain/roundup';
import { gatherRoundUp, keepRoundUp } from '$lib/brain/roundup.server';
import { db } from '$lib/db';
import { appSettings, daydreamThoughts } from '$lib/db/schema';
import { notifyOwner } from '$lib/server/notify';
import { DEFAULT_SUBJECT } from '../types';
import { DAILY_RAISE_CAP, DAYDREAM_CHANNELS, FEED_PATH, noteHref, outcomeOf } from '../think/notes';
import { RING_DEADLINE, ringsForDeadline } from '../think/ring';
import { subjectOf } from '../think/subjects';
import { countRaisedToday } from '../think/notes.server';
import { localDayOf } from '../think/shelf';
import { MAIL_ROOM_PATH, MAIL_ROOM_REASON } from '../mail-room';
import { CHASES_PER_DAY, CHASE_MAX_AGE_DAYS, NO_STEP_REASON, SITE_IDEA_REASON, chaseDue, chaseOrder, chaseText, digestDue, digestText, type LoopRow } from './loops';
import { IDEAS } from '../idea-href';

export const LOOPS_KEY = 'daydream.loops';
const KEEP_CHASES = 200;

interface LoopsState {
  /** `raised` false: the route held it back. Still its one chase, but not a push spent. */
  chases: Array<{ id: string; at: string; raised?: boolean }>;
  digestWeek: string | null;
}

function clean(raw: unknown): LoopsState {
  const r = raw && typeof raw === 'object' ? (raw as Partial<LoopsState>) : {};
  return {
    chases: (Array.isArray(r.chases) ? r.chases : []).filter((c) => c && typeof c.id === 'string' && typeof c.at === 'string').slice(-KEEP_CHASES),
    digestWeek: typeof r.digestWeek === 'string' ? r.digestWeek : null,
  };
}

/** Read straight from the table: `getSetting`'s cache is per process. */
async function loadLoops(): Promise<LoopsState> {
  const [row] = await db.select({ value: appSettings.value }).from(appSettings).where(eq(appSettings.key, LOOPS_KEY)).limit(1);
  return clean(row?.value);
}

async function change(fn: (s: LoopsState) => LoopsState): Promise<void> {
  await db.transaction(async (tx) => {
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${LOOPS_KEY}))`);
    const [row] = await tx.select({ value: appSettings.value }).from(appSettings).where(eq(appSettings.key, LOOPS_KEY)).limit(1);
    const next = fn(clean(row?.value));
    await tx
      .insert(appSettings)
      .values({ key: LOOPS_KEY, value: next })
      .onConflictDoUpdate({ target: appSettings.key, set: { value: next, updatedAt: new Date() } });
  });
}

/** Chases sent today — they spend the same allowance as new notes (`run.ts`). */
export async function chasesToday(now = new Date()): Promise<number> {
  const today = localDayOf(now);
  return (await loadLoops()).chases.filter((c) => c.raised !== false && localDayOf(new Date(c.at)) === today).length;
}

const THINK_KIND = sql`${daydreamThoughts.kind} like 'think\\_%'`;

/** Chase the notes due one. Returns how many went. */
export async function chaseOpenLoops(now = new Date()): Promise<{ chased: number; due: number }> {
  const state = await loadLoops();
  const today = localDayOf(now);
  const sentToday = state.chases.filter((c) => c.raised !== false && localDayOf(new Date(c.at)) === today).length;
  if (sentToday >= CHASES_PER_DAY) return { chased: 0, due: 0 };

  const rows = await db
    .select({
      id: daydreamThoughts.id,
      kind: daydreamThoughts.kind,
      evidence: daydreamThoughts.evidence,
      title: daydreamThoughts.title,
      narrative: daydreamThoughts.narrative,
      actions: daydreamThoughts.proposedActions,
      deliveredAt: daydreamThoughts.deliveredAt,
      relevantUntil: daydreamThoughts.relevantUntil,
    })
    .from(daydreamThoughts)
    .where(
      and(
        THINK_KIND,
        eq(daydreamThoughts.subject, DEFAULT_SUBJECT),
        eq(daydreamThoughts.channel, 'push'),
        inArray(daydreamThoughts.status, ['delivered', 'seen']),
        isNull(daydreamThoughts.feedback),
        gte(daydreamThoughts.deliveredAt, new Date(now.getTime() - CHASE_MAX_AGE_DAYS * 86_400_000)),
      ),
    )
    .orderBy(desc(daydreamThoughts.deliveredAt))
    .limit(200);

  const chased = new Set(state.chases.map((c) => c.id));
  // With an ambition on, only a date running out is worth a second word (`think/ring.ts`).
  const datedOnly = (await activeNow()).length > 0;
  const due = rows
    .filter((r): r is typeof r & { deliveredAt: Date } => !!r.deliveredAt && (!datedOnly || !!r.relevantUntil))
    .map((r): LoopRow => ({ id: r.id, title: r.title, narrative: r.narrative, actions: r.actions, deliveredAt: r.deliveredAt, until: r.relevantUntil ? localDayOf(r.relevantUntil) : null }))
    .filter((r) => chaseDue(r, { now, today, chased }))
    .sort(chaseOrder);
  if (!due.length) return { chased: 0, due: 0 };

  let budget = Math.min(CHASES_PER_DAY - sentToday, DAILY_RAISE_CAP - (await countRaisedToday(now)) - sentToday);
  let sent = 0;
  const source = new Map(rows.map((r) => [r.id, r]));
  for (const row of due) {
    if (budget <= 0) break;
    const text = chaseText(row, today);
    const src = source.get(row.id);
    const rings = !!src && ringsForDeadline({ outcome: outcomeOf(src.kind), subject: subjectOf(src.evidence), until: row.until, written: localDayOf(row.deliveredAt), today });
    const res = await notifyOwner({
      category: 'daydream',
      title: text.title,
      body: text.body,
      url: noteHref(row.id),
      dedupeKey: `daydream-chase:${row.id}`,
      channels: DAYDREAM_CHANNELS,
      data: { thoughtId: row.id, chase: true, ...(rings ? RING_DEADLINE : {}) },
    }).catch(() => null);
    // Marked whether or not the route let it through: one chase, ever.
    await change((s) => ({ ...s, chases: [...s.chases, { id: row.id, at: now.toISOString(), raised: !!res?.raised }].slice(-KEEP_CHASES) }));
    if (res?.raised) {
      sent++;
      budget--;
    }
  }
  return { chased: sent, due: due.length };
}

/** With an ambition on, the same Sunday message is the round-up (`$lib/brain/roundup`): the push says it is ready, the feed page holds it. */
async function sendRoundUp(week: string, now: Date, siteNews: (since: Date) => Promise<string[]>): Promise<boolean> {
  const ideas = await db
    .select({ title: daydreamThoughts.title })
    .from(daydreamThoughts)
    .where(and(THINK_KIND, eq(daydreamThoughts.suppressedReason, SITE_IDEA_REASON), isNull(daydreamThoughts.feedback), gte(daydreamThoughts.createdAt, new Date(now.getTime() - 7 * 86_400_000))))
    .orderBy(desc(daydreamThoughts.createdAt))
    .limit(3);
  const news = await siteNews(new Date(now.getTime() - 7 * 86_400_000)).catch((err) => {
    console.error('[daydream] round-up: site news not read:', err instanceof Error ? err.message : err);
    return [] as string[];
  });
  const round = await gatherRoundUp(await activeNow(), now, [...ideas.map((r) => `Suggested for the site: ${r.title}`), ...news.slice(0, 3)]);
  // Kept before it is said: the link must have something behind it.
  await keepRoundUp(round);
  const res = await notifyOwner({
    category: 'daydream',
    ...roundUpText(round),
    url: `${FEED_PATH}?roundup=1`,
    dedupeKey: `daydream-digest:${week}`,
    channels: DAYDREAM_CHANNELS,
  }).catch(() => null);
  if (res?.raised || res?.reason === 'duplicate') await change((s) => ({ ...s, digestWeek: week }));
  return !!res?.raised;
}

/** Sunday evening: one push for the week's notes that had nothing to do. */
export async function sendWeeklyDigest(now = new Date(), siteNews: (since: Date) => Promise<string[]> = async () => []): Promise<boolean> {
  const state = await loadLoops();
  const { due, week } = digestDue(now, state.digestWeek);
  if (!due) return false;
  if ((await activeNow()).length) return sendRoundUp(week, now, siteNews);
  const since = new Date(now.getTime() - 7 * 86_400_000);
  const all = await db
    .select({ title: daydreamThoughts.title, why: daydreamThoughts.suppressedReason })
    .from(daydreamThoughts)
    .where(
      and(
        THINK_KIND,
        eq(daydreamThoughts.subject, DEFAULT_SUBJECT),
        eq(daydreamThoughts.status, 'suppressed'),
        // The round-up's own too: held while an ambition was on that has since been rested.
        inArray(daydreamThoughts.suppressedReason, [NO_STEP_REASON, SITE_IDEA_REASON, ROUNDUP_REASON, DONE_REASON]),
        isNull(daydreamThoughts.feedback),
        gte(daydreamThoughts.createdAt, new Date(now.getTime() - 7 * 86_400_000)),
      ),
    )
    .orderBy(desc(daydreamThoughts.createdAt))
    .limit(50);
  const rows = all.filter((r) => r.why !== SITE_IDEA_REASON);
  const site = {
    ideas: all.filter((r) => r.why === SITE_IDEA_REASON).map((r) => r.title),
    news: await siteNews(since).catch((err) => {
      console.error('[daydream] digest: site news not read:', err instanceof Error ? err.message : err);
      return [] as string[];
    }),
  };
  const [mail] = await db
    .select({ n: sql<number>`count(*)::int` })
    .from(daydreamThoughts)
    .where(
      and(
        THINK_KIND,
        eq(daydreamThoughts.subject, DEFAULT_SUBJECT),
        eq(daydreamThoughts.status, 'suppressed'),
        eq(daydreamThoughts.suppressedReason, MAIL_ROOM_REASON),
        gte(daydreamThoughts.createdAt, new Date(now.getTime() - 7 * 86_400_000)),
      ),
    );
  const mailNotes = mail?.n ?? 0;
  const siteWeek = site.ideas.length + site.news.length > 0;
  if (!rows.length && !mailNotes && !siteWeek) {
    await change((s) => ({ ...s, digestWeek: week }));
    return false;
  }
  const text = digestText(rows.map((r) => r.title), rows.length, mailNotes, site);
  const res = await notifyOwner({
    category: 'daydream',
    title: text.title,
    body: text.body,
    url: siteWeek ? IDEAS : rows.length ? FEED_PATH : MAIL_ROOM_PATH,
    dedupeKey: `daydream-digest:${week}`,
    channels: DAYDREAM_CHANNELS,
  }).catch(() => null);
  // Stamped only once it went, or was already sent: a failed raise tries again next cycle.
  if (res?.raised || res?.reason === 'duplicate') await change((s) => ({ ...s, digestWeek: week }));
  return !!res?.raised;
}
