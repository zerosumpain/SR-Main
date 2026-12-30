/**
 * Telling the owner. A finished run and a changed conclusion are told at once;
 * everything else waits for one digest a day.
 *
 * Nothing here can tell him twice: each notification has an id worked out from
 * what it is about, so a second try after a crash finds the first.
 */
import { createHash } from 'node:crypto';
import { and, eq, gt, inArray, isNull, lte, or, sql } from 'drizzle-orm';
import { db } from '$lib/db';
import { notificationEvents, researchSessions, researchUpdates } from '$lib/db/schema';
import { notifyOwner, type NotifyInput } from '$lib/server/notify';
import type { StepReport } from '../types';
import { plural } from './run.server';

export const CATEGORY = 'research';
const DAY = 24 * 60 * 60_000;
/** The digest goes out in the first tick after this hour, London time. */
const DIGEST_FROM = 8;
const DIGEST_UNTIL = 21;
const RUNS_IN_DIGEST = 6;

/** The ledger's ids are UUIDs: the same words always give the same one. */
export function idFor(key: string): string {
  const h = createHash('sha256').update(`research:${key}`).digest('hex');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-5${h.slice(13, 16)}-a${h.slice(17, 20)}-${h.slice(20, 32)}`;
}

async function raise(key: string, input: Omit<NotifyInput, 'category' | 'eventId' | 'dedupeKey'>): Promise<boolean> {
  const out = await notifyOwner({ ...input, category: CATEGORY, eventId: idFor(key), dedupeKey: `research:${key}` });
  // Raised now or raised before: dealt with. Anything else is tried again next time.
  return out.raised || out.reason === 'duplicate';
}

const short = (s: string | null | undefined, max: number) => {
  const t = (s ?? '').replace(/\s+/g, ' ').trim();
  return t.length > max ? `${t.slice(0, max - 1).trimEnd()}\u2026` : t;
};
const markTold = (ids: string[], now: Date) => (ids.length ? db.update(researchUpdates).set({ toldAt: now }).where(inArray(researchUpdates.id, ids)) : null);

// Not the runs jkai starts for an ambition: it reads those itself and brings him what matters ($lib/brain/research.server).
const mine = and(eq(researchSessions.engine, 'steps'), eq(researchSessions.principalId, 'owner'), sql`${researchSessions.seedContext} ->> 'ambitionId' IS NULL`);

async function tellFinished(now: Date): Promise<number> {
  const over = await db
    .select()
    .from(researchSessions)
    .where(and(mine, inArray(researchSessions.status, ['complete', 'partial', 'failed']), gt(researchSessions.completedAt, new Date(now.getTime() - DAY)),
      // He stopped it himself and was told so then. The last answer is written in a round of its own that says why.
      sql`NOT EXISTS (SELECT 1 FROM research_step q WHERE q.session_id = ${researchSessions.id} AND q.round = ${researchSessions.round} AND q.kind = 'settle' AND q.payload ->> 'closing' = 'stopped')`));
  // A run given another question finishes again, and that is news again: hence the time in the key.
  const keyed = over.map((r) => ({ r, key: `finished:${r.id}:${r.completedAt!.toISOString()}` }));
  if (!keyed.length) return 0;
  const told = new Set((await db.select({ id: notificationEvents.id }).from(notificationEvents).where(inArray(notificationEvents.id, keyed.map((k) => idFor(k.key))))).map((e) => e.id));
  let n = 0;
  for (const { r, key } of keyed) {
    if (told.has(idFor(key))) continue;
    const answer = (r.report as StepReport | null)?.executive_summary;
    const ok = await raise(key, {
      title: `${r.status === 'failed' ? 'Research could not finish' : r.status === 'partial' ? 'Research finished, with something missing' : answer ? 'Research finished' : 'Research finished without an answer'}: ${short(r.topic, 110)}`,
      body: [short(r.status === 'failed' ? r.errorMessage : (answer ?? (r.status === 'complete' ? r.errorMessage : null)), 500), r.status === 'partial' ? short(r.errorMessage, 200) : ''].filter(Boolean).join('\n\n') || 'Open it to see what was found.',
      url: `/research/${r.id}`,
      severity: r.status === 'complete' ? 'info' : 'warn',
    });
    if (!ok) continue;
    n += 1;
    // What the run found on the way is in the answer he has just been sent.
    await db.update(researchUpdates).set({ toldAt: now }).where(and(eq(researchUpdates.sessionId, r.id), isNull(researchUpdates.toldAt), lte(researchUpdates.createdAt, r.completedAt!)));
  }
  return n;
}

const untold = () =>
  db
    .select({ update: researchUpdates, topic: researchSessions.topic, seenAt: researchSessions.seenAt })
    .from(researchUpdates)
    .innerJoin(researchSessions, eq(researchSessions.id, researchUpdates.sessionId))
    .orderBy(researchUpdates.createdAt);

async function tellMaterial(now: Date): Promise<number> {
  const rows = await untold().where(and(mine, isNull(researchUpdates.toldAt), eq(researchUpdates.material, true), gt(researchUpdates.createdAt, new Date(now.getTime() - 2 * DAY))));
  let n = 0;
  for (const { update: u, topic, seenAt } of rows) {
    if (!(seenAt && seenAt > u.createdAt)) {
      const ok = await raise(`update:${u.id}`, { title: short(u.headline, 160), body: [short(u.body, 500), `From your research: ${short(topic, 120)}`].filter(Boolean).join('\n\n'), url: `/research/${u.sessionId}` });
      if (!ok) continue;
      n += 1;
    }
    await markTold([u.id], now);
  }
  return n;
}

const london = (now: Date) => {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/London', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', hourCycle: 'h23' }).formatToParts(now).map((x) => [x.type, x.value]));
  return { day: `${p.year}-${p.month}-${p.day}`, hour: Number(p.hour) };
};

const COUNTED: Record<string, [string, string]> = {
  finding: ['new finding', 'new findings'],
  'page-changed': ['page changed', 'pages changed'],
  'changed-mind': ['change of answer', 'changes of answer'],
  gap: ['new question', 'new questions'],
};

async function tellDigest(now: Date): Promise<boolean> {
  const { day, hour } = london(now);
  if (hour < DIGEST_FROM || hour >= DIGEST_UNTIL) return false;
  // A run still being worked on tells its own story when it finishes; one that keeps looking belongs in the digest.
  const waiting = await untold().where(and(
    mine, isNull(researchUpdates.toldAt), eq(researchUpdates.material, false),
    or(eq(researchSessions.mode, 'standing'), inArray(researchSessions.status, ['complete', 'partial', 'failed', 'cancelled'])),
  ));
  if (!waiting.length) return false;
  const key = `digest:${day}`;
  const [sent] = await db.select({ at: notificationEvents.createdAt }).from(notificationEvents).where(eq(notificationEvents.id, idFor(key))).limit(1);
  if (sent) {
    // Today's has gone. Anything older than it was in it, even if we stopped before saying so.
    await markTold(waiting.filter((w) => w.update.createdAt <= sent.at).map((w) => w.update.id), now);
    return false;
  }
  const seen = waiting.filter((w) => w.seenAt && w.seenAt > w.update.createdAt);
  const news = waiting.filter((w) => !seen.includes(w) && COUNTED[w.update.kind]);
  const dull = waiting.filter((w) => !seen.includes(w) && !COUNTED[w.update.kind]);
  if (news.length) {
    const runs = new Map<string, typeof news>();
    for (const w of news) runs.set(w.update.sessionId, [...(runs.get(w.update.sessionId) ?? []), w]);
    const said = [...runs.values()].sort((a, b) => b.length - a.length).slice(0, RUNS_IN_DIGEST).map((of) => {
      const counts = Object.entries(COUNTED).flatMap(([kind, [one, many]]) => {
        const n = of.filter((w) => w.update.kind === kind).length;
        return n ? [plural(n, one, many)] : [];
      });
      return `${short(of[0].topic, 90)}: ${counts.join(', ')}. ${short(of.at(-1)!.update.headline, 140)}`;
    });
    const more = runs.size - said.length;
    const ok = await raise(key, {
      title: runs.size === 1 ? `Your research has news: ${short(news[0].topic, 110)}` : `News from ${runs.size} pieces of research`,
      body: [...said, more > 0 ? `And ${more} more.` : ''].filter(Boolean).join('\n\n'),
      url: runs.size === 1 ? `/research/${news[0].update.sessionId}` : '/research',
    });
    if (!ok) return false;
  }
  await markTold([...seen, ...news, ...dull].map((w) => w.update.id), now);
  return news.length > 0;
}

export async function tellOwner(now = new Date()): Promise<{ finished: number; changed: number; digest: boolean }> {
  return { finished: await tellFinished(now), changed: await tellMaterial(now), digest: await tellDigest(now) };
}
