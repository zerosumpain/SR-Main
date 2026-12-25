// src/lib/daydream/joined/joined.server.ts
//
// The joins he has been told about, what was looked at and left, and one search
// over every stream. OWNER ONLY. The state is one row in `app_settings`, read
// straight from the table: `getSetting` caches per process, and there are two.

import { and, desc, eq, gte, isNotNull, sql } from 'drizzle-orm';
import { db } from '$lib/db';
import { appSettings, daydreamThoughts } from '$lib/db/schema';
import { normaliseName } from '$lib/intel-client/names';
import { DEFAULT_SUBJECT } from '../types';
import { countsAgainst } from '../reasons';
import { findTraces, linksIn } from './join';
import { readJoinedState, type JoinedState } from './judge';
import { datesInWords, STAKES, WORTH_EVIDENCE_KIND, readJoined, type JoinedPart, type Stake, type Stream } from './shape';
import { loadTraces, loadTracesFor } from './traces.server';
import type { Trace } from './traces';
import type { Votes } from './worth';
import { VOTE_DAYS } from '../scoring';
import { localDay } from '../features/build';
import { isOnFeed, toNativeDetail } from '../think/notes';

const KEY = 'daydream.joined';
/** A join nobody has answered in this long is not going to be. */
const SHOWN_DAYS = 30;

export async function loadJoinedState(): Promise<JoinedState> {
  const [row] = await db.select({ value: appSettings.value }).from(appSettings).where(eq(appSettings.key, KEY)).limit(1);
  return readJoinedState(row?.value);
}

export async function saveJoinedState(state: JoinedState): Promise<void> {
  await db.insert(appSettings).values({ key: KEY, value: state }).onConflictDoUpdate({ target: appSettings.key, set: { value: state, updatedAt: new Date() } });
}

const isJoined = sql`${daydreamThoughts.evidence} @> ${JSON.stringify([{ kind: WORTH_EVIDENCE_KIND }])}::jsonb`;

/** Yes, and "fewer like this", to earlier joins, by what was at stake in them. */
export async function loadVotes(now: Date): Promise<Votes> {
  const rows = await db.select({ evidence: daydreamThoughts.evidence, feedback: daydreamThoughts.feedback, note: daydreamThoughts.feedbackNote }).from(daydreamThoughts)
    .where(and(eq(daydreamThoughts.subject, DEFAULT_SUBJECT), isJoined, isNotNull(daydreamThoughts.feedback), gte(daydreamThoughts.createdAt, new Date(now.getTime() - VOTE_DAYS * 86_400_000))));
  const votes: Votes = {};
  for (const r of rows) {
    const stake = STAKES.find((s) => s === readJoined(r.evidence)?.stake);
    if (!stake) continue;
    const v = (votes[stake] ??= { yes: 0, no: 0 });
    if (r.feedback === 'useful') v.yes++;
    else if (countsAgainst(r)) v.no++;
  }
  return votes;
}

export interface JoinedNote {
  id: string;
  title: string;
  summary: string;
  next: string | null;
  stake: Stake;
  worth: number;
  why: string;
  parts: JoinedPart[];
  createdAt: string;
  /** The last day it is worth acting on. */
  until: string | null;
  /** The press that carries its step out, when code has one. */
  press: { by: 'do' | 'solve'; kind: string; label: string; done: boolean; undoable: boolean } | null;
}

/** The joins still in front of him, the most worth first. `id`: that one, answered or not. */
export async function loadJoined(now = new Date(), opts: { id?: string } = {}): Promise<JoinedNote[]> {
  const { ROW_COLUMNS } = await import('../think/notes.server');
  const rows = await db.select(ROW_COLUMNS).from(daydreamThoughts)
    .where(and(eq(daydreamThoughts.subject, DEFAULT_SUBJECT), isJoined, opts.id ? eq(daydreamThoughts.id, opts.id) : gte(daydreamThoughts.createdAt, new Date(now.getTime() - SHOWN_DAYS * 86_400_000))))
    .orderBy(desc(daydreamThoughts.createdAt)).limit(60);
  const out: JoinedNote[] = [];
  for (const row of rows) {
    const j = readJoined(row.evidence);
    if (!j) continue;
    const n = toNativeDetail(row, undefined, now);
    const pressed = n.act?.status === 'done' || n.act?.status === 'sent' || n.solution?.state === 'done';
    if (!opts.id && (!isOnFeed(row) || row.feedback || n.stale || pressed)) continue;
    const press = n.act && n.act.status !== 'open'
      ? { by: 'do' as const, kind: n.act.kind ?? '', label: n.act.label, done: n.act.status === 'done' || n.act.status === 'sent', undoable: n.act.undoable }
      : n.solution && n.solution.kind !== 'open' ? { by: 'solve' as const, kind: n.solution.kind, label: n.solution.label, done: n.solution.state === 'done', undoable: n.solution.undoable } : null;
    out.push({ id: n.id, title: n.title, summary: n.summary, next: n.next, ...j, createdAt: n.createdAt, until: row.relevantUntil ? localDay(row.relevantUntil) : null, press });
  }
  return out.sort((a, b) => b.worth - a.worth);
}

/**
 * Its button was taken back, so it is in front of him again. The press had
 * counted as a yes and put it away; both go with it.
 */
export async function reopenJoined(id: string): Promise<void> {
  await db.update(daydreamThoughts)
    .set({ status: sql`CASE WHEN ${daydreamThoughts.suppressedReason} IS NULL THEN 'new' ELSE 'suppressed' END`, feedback: null, feedbackSource: null, feedbackAt: null, updatedAt: new Date() })
    .where(and(eq(daydreamThoughts.id, id), isJoined));
}

export interface SearchHit {
  ref: string;
  stream: Stream;
  day: string;
  title: string;
  /** The line under it. */
  says: string;
  href: string | null;
  /** What it goes with in the other streams. */
  with: Array<{ ref: string; stream: Stream; title: string; href: string | null; why: string }>;
}

const line = (t: Trace): string => {
  const [head, ...rest] = t.text.split('\n');
  return (rest[0] || head).slice(0, 220);
};

/** One search over all of it. Each hit says what it goes with, whether or not that says the words. */
export async function searchEverything(q: string, now = new Date(), limit = 24): Promise<{ hits: SearchHit[]; missing: Stream[] }> {
  const words = normaliseName(q).split(' ').filter((w) => w.length > 1).slice(0, 8);
  if (!words.length) return { hits: [], missing: [] };
  const [found, around] = await Promise.all([loadTracesFor(words, now), loadTraces(now)]);
  const traces = [...new Map([...around.traces, ...found.traces].map((t) => [t.ref, t])).values()];
  const by = new Map(traces.map((t) => [t.ref, t]));
  const links = linksIn(traces, localDay(now));
  const hits = findTraces(traces, q, limit).map(({ trace: t }): SearchHit => ({
    ref: t.ref, stream: t.stream, day: t.day, title: t.title, says: datesInWords(line(t)), href: t.href,
    with: links.filter((l) => l.a === t.ref || l.b === t.ref).slice(0, 3).map((l) => {
      const o = by.get(l.a === t.ref ? l.b : l.a)!;
      return { ref: o.ref, stream: o.stream, title: o.title, href: o.href, why: datesInWords(l.why[0]) };
    }),
  }));
  return { hits, missing: [...new Set([...found.missing, ...around.missing])] };
}
