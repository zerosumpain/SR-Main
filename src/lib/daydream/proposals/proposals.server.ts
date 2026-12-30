// src/lib/daydream/proposals/proposals.server.ts
//
// Handing leads to the thinking engine in SR-Jkai-Core and taking back what it
// made of them. The engine works on its own; this looks in on it every couple of
// minutes (`heartbeat/activities/daydream-propose.ts`).

import { and, desc, eq, gte, inArray, isNull, like, ne, or, sql } from 'drizzle-orm';
import { activeNow } from '$lib/brain/ambitions.server';
import { db } from '$lib/db';
import { daydreamThoughts, heartbeatActions, jkaiAct, jkaiPlan } from '$lib/db/schema';
import { deleteFromExtracted, getFromExtracted, postToExtracted } from '$lib/server/extracted-app';
import { getSetting, setSetting } from '$lib/server/models/settings';
import { notifyOwner } from '$lib/server/notify';
import { roundUpDay } from '../act/loops';
import { chasesToday } from '../act/loops.server';
import { noteAct } from '../act/plan';
import { solutionView } from '../act/solution';
import { sourceReads } from '../commissioning';
import { localDay } from '../features/build';
import { HELD_REASON, readCheck, withoutStep } from '../second-look';
import { recordFeedback } from '../thought-store';
import { sourceText, describeSource, splitNarrative } from '../think/explain';
import { DAILY_RAISE_CAP, DAYDREAM_CHANNELS, FEED_HELD_REASONS, isOnFeed, noteHref } from '../think/notes';
import { ROW_COLUMNS, countRaisedToday } from '../think/notes.server';
import { dayToStored, stalenessOf } from '../think/shelf';
import { PRIVATE_TOOLS, createToolbox } from '../think/tools';
import { DEFAULT_SUBJECT, errMsg } from '../types';
import { wholeEmails } from '../whole-email.server';
import { PROPOSALS_KEY, STOCK_PROPOSALS, goesQuietly, isLeft, leadOf, noteWords, readPerDay, readProposal, readThinking, withThinking, withoutThinking, type LeadRow, type Thinking } from './proposal';

export const PROPOSE_ACTION = 'daydream-propose';
const API = '/api/jkai/service/think';
const TIMEOUT_MS = 8_000;
/** Longer than any run: one left behind by a fault is let go. */
const GIVE_UP_MS = 6 * 3_600_000;
/** Reads replayed for it. It can look up the rest. */
const READS_MAX = 5;

type Row = Awaited<ReturnType<typeof readRows>>[number];
const THINK = and(like(daydreamThoughts.kind, 'think\\_%'), eq(daydreamThoughts.subject, DEFAULT_SUBJECT));
const HAS_THINKING = sql`${daydreamThoughts.proposedActions} @> '[{"kind":"thinking"}]'::jsonb`;
const readRows = (where: ReturnType<typeof and>) => db.select({ ...ROW_COLUMNS, dedupeKey: daydreamThoughts.dedupeKey }).from(daydreamThoughts).where(where).orderBy(desc(daydreamThoughts.createdAt)).limit(200);

export async function loadPerDay(): Promise<number> {
  return readPerDay((await getSetting<{ perDay?: unknown }>(PROPOSALS_KEY).catch(() => null))?.perDay) ?? STOCK_PROPOSALS;
}
export const setPerDay = (perDay: number): Promise<unknown> => setSetting(PROPOSALS_KEY, { perDay });

const settled = (r: Row): boolean =>
  !!r.feedback || !!r.reviewVerdict || ['done', 'sent'].includes(noteAct(r.proposedActions, null, r.title)?.status ?? '') || solutionView(r.proposedActions)?.state === 'done';

export const toLead = (r: Row, now: Date): LeadRow => ({
  id: r.id, kind: r.kind, createdAt: r.createdAt, settled: settled(r), stale: !!stalenessOf(r, { stage: 'spotted', now }), thinking: readThinking(r.proposedActions), went: readCheck(r.proposedActions)?.went ?? null,
});

/** The last few days' notes on the page, and any older one with thinking under way. */
export async function loadLeads(now: Date): Promise<Row[]> {
  const rows = await readRows(and(THINK, or(gte(daydreamThoughts.createdAt, new Date(now.getTime() - 4 * 86_400_000)), HAS_THINKING)));
  return rows.filter((r) => isOnFeed(r) || ['asked', 'thinking'].includes(readThinking(r.proposedActions)?.state ?? ''));
}

/** Those begun by itself today, whatever came of them (the dropped are off the page and still count), and all that have finished since a moment. */
export async function begunSince(since: Date, now: Date): Promise<{ today: number; finished: number }> {
  const all = (await readRows(and(THINK, HAS_THINKING))).flatMap((r) => readThinking(r.proposedActions) ?? []);
  return {
    today: all.filter((t) => t.by === 'daydream' && t.begun === localDay(now)).length,
    finished: all.filter((t) => (t.state === 'ready' || t.state === 'leave') && Date.parse(t.at) >= since.getTime()).length,
  };
}

export interface LetGo {
  id: string;
  title: string;
  why: string;
  at: string;
}
/** What was thought through lately and dropped without a word to him. */
export async function letGoLately(now: Date): Promise<LetGo[]> {
  const rows = await readRows(and(THINK, HAS_THINKING, eq(daydreamThoughts.status, 'suppressed'), gte(daydreamThoughts.updatedAt, new Date(now.getTime() - 7 * 86_400_000))));
  return rows.flatMap((r) => {
    const t = readThinking(r.proposedActions);
    return t && isLeft(t) && !isOnFeed(r) ? [{ id: r.id, title: r.title, why: t.why, at: t.at }] : [];
  }).sort((a, b) => b.at.localeCompare(a.at));
}

async function keep(id: string, change: (actions: unknown) => unknown, more: Partial<typeof daydreamThoughts.$inferInsert> = {}): Promise<void> {
  await db.transaction(async (tx) => {
    const [row] = await tx.select({ actions: daydreamThoughts.proposedActions }).from(daydreamThoughts).where(eq(daydreamThoughts.id, id)).for('update');
    if (row) await tx.update(daydreamThoughts).set({ ...more, proposedActions: change(row.actions) as Array<{ kind: string; label: string; payload: string }>, updatedAt: new Date() }).where(eq(daydreamThoughts.id, id));
  });
}

// ── Out ─────────────────────────────────────────────────────────────────────

/** What the note rested on, read again now: the emails whole, and the figures as they stand. */
async function sourcesOf(r: Row, now: Date): Promise<Array<{ label: string; text: string }>> {
  const ids = (Array.isArray(r.evidence) ? (r.evidence as Array<{ id?: unknown }>) : []).flatMap((e) => (typeof e?.id === 'string' && e.id.startsWith('email:') ? [e.id.slice(6)] : []));
  const emails = await wholeEmails(ids).catch(() => []);
  const toolbox = createToolbox({ set: 'private', now, day: localDay(now), subject: DEFAULT_SUBJECT });
  const reads: Array<{ label: string; text: string }> = [];
  for (const read of sourceReads(r.evidence, PRIVATE_TOOLS).slice(0, READS_MAX)) {
    const got = await toolbox.call(read.tool, read.args).catch(() => null);
    if (got && !got.failed && got.card?.text) reads.push({ label: sourceText(describeSource(read.tool, read.args)), text: got.card.text });
  }
  return [...emails, ...reads];
}

interface Run {
  threadId: string;
  status: string;
  steps?: Thinking['steps'];
  question?: string;
  settled?: { verdict?: unknown; why?: unknown } | null;
}

/** Hand one over. Throws when the engine cannot be reached: the note is as it was, and is tried again. */
export async function begin(r: Row, now: Date): Promise<void> {
  const by = readThinking(r.proposedActions)?.by ?? 'daydream';
  const run = await postToExtracted<Run>('jkai-core', API, { ref: r.id, lead: leadOf(r, await sourcesOf(r, now)), ...(r.ambitionId ? { ambition: r.ambitionId } : {}) }, { timeoutMs: TIMEOUT_MS });
  const split = splitNarrative(r.narrative);
  await keep(r.id, (a) => withThinking(a, {
    state: 'thinking', at: now.toISOString(), begun: localDay(now), by, threadId: run.threadId, question: '', steps: run.steps ?? [], proposal: null, why: '', lead: { title: r.title, body: split.next ? `${split.summary}\n\nIt suggested: ${split.next}` : split.summary },
  }));
}

// ── Back ────────────────────────────────────────────────────────────────────

export type Came = 'going' | 'ready' | 'left' | 'failed' | 'called off';

/** Look in on one that is under way. */
export async function lookIn(r: Row, now: Date): Promise<{ came: Came; rang: boolean }> {
  const t = readThinking(r.proposedActions)!;
  const path = `${API}?ref=${encodeURIComponent(r.id)}`;
  // Answered or put away since: it is not to go on spending on it.
  if (r.feedback === 'not_useful' || r.feedback === 'never_kind' || !isOnFeed(r)) {
    await deleteFromExtracted('jkai-core', path, { timeoutMs: TIMEOUT_MS }).catch(() => null);
    await keep(r.id, withoutThinking);
    return { came: 'called off', rang: false };
  }
  const failed = async (why: string) => {
    await keep(r.id, (a) => withThinking(a, { ...t, state: 'failed', at: now.toISOString(), why }));
    return { came: 'failed' as const, rang: false };
  };
  let run: Run;
  try {
    run = await getFromExtracted<Run>('jkai-core', path, { timeoutMs: TIMEOUT_MS });
  } catch (err) {
    if (now.getTime() - Date.parse(t.at) > GIVE_UP_MS) return failed('It could not be reached.');
    console.warn(`[daydream] thinking on ${r.id} not read: ${errMsg(err)}`);
    return { came: 'going', rang: false };
  }
  if (['queued', 'running', 'waiting'].includes(run.status)) {
    if (now.getTime() - Date.parse(t.at) > GIVE_UP_MS) return failed('It took too long.');
    const steps = run.steps ?? [];
    if (JSON.stringify(steps) !== JSON.stringify(t.steps)) await keep(r.id, (a) => withThinking(a, { ...t, steps, question: run.question ?? '' }));
    return { came: 'going', rang: false };
  }
  const done: Thinking = { ...t, at: now.toISOString(), steps: [], question: run.question ?? '' };
  if (run.status === 'done' && run.settled?.verdict === 'drop' && typeof run.settled.why === 'string') {
    const why = run.settled.why;
    // It stays on the page and says to leave it, or goes without a word.
    const quiet = goesQuietly({ by: t.by, delivered: !!r.deliveredAt, answered: !!r.feedback, went: readCheck(r.proposedActions)?.went ?? null });
    await keep(r.id, (a) => withThinking(withoutStep(a), { ...done, state: 'leave', why }), quiet ? { status: 'suppressed', channel: 'silent', suppressedReason: `${HELD_REASON}: not worth it: ${why}`.slice(0, 400) } : {});
    return { came: 'left', rang: false };
  }
  const proposal = run.status === 'done' ? readProposal(run.settled) : null;
  if (!proposal) return failed('It could not finish. What it had read is still in its thread.');

  const words = noteWords(proposal);
  // The step a look guessed at goes: the proposal has its own.
  await keep(r.id, (a) => withThinking(withoutStep(a), { ...done, state: 'ready', proposal }), { ...words, verified: true, ...(proposal.by ? { relevantUntil: dayToStored(proposal.by) } : {}) });
  const room = t.by === 'john' || DAILY_RAISE_CAP - (await countRaisedToday(now)) - (await chasesToday(now).catch(() => 0)) > 0;
  if (!room) return { came: 'ready', rang: false };
  // With an ambition on, one begun by itself speaks now only when its date runs out before Sunday's round-up.
  const beforeSunday = !!proposal.by && proposal.by >= localDay(now) && proposal.by <= roundUpDay(now);
  if (t.by !== 'john' && !beforeSunday && (await activeNow()).length) return { came: 'ready', rang: false };
  const sent = await notifyOwner({
    category: 'daydream', title: words.title, body: proposal.recommendation, url: noteHref(r.id), dedupeKey: `${r.dedupeKey}:proposal:${t.at}`, channels: DAYDREAM_CHANNELS, data: { thoughtId: r.id, kind: r.kind, proposal: true },
  });
  if (sent.raised) await db.update(daydreamThoughts).set({ status: 'delivered', channel: 'push', deliveredAt: now, updatedAt: now }).where(and(eq(daydreamThoughts.id, r.id), inArray(daydreamThoughts.status, ['new', 'suppressed', 'delivered'])));
  return { came: 'ready', rang: sent.raised };
}

// ── His presses ─────────────────────────────────────────────────────────────

const one = async (id: string): Promise<Row | null> => (await readRows(and(THINK, eq(daydreamThoughts.id, id))))[0] ?? null;

/** "Think it through". Left for the worker, which is woken for it. */
export async function askFor(id: string, now = new Date()): Promise<string | null> {
  const r = await one(id);
  if (!r) return 'There is no such note.';
  const t = readThinking(r.proposedActions);
  if (t?.state === 'asked' || t?.state === 'thinking') return null;
  await keep(id, (a) => withThinking(a, { state: 'asked', at: now.toISOString(), begun: null, by: 'john', threadId: null, question: '', steps: [], proposal: null, why: '', lead: null }), FEED_HELD_REASONS.some((x) => r.suppressedReason?.startsWith(x)) || r.status !== 'suppressed' ? {} : { status: 'seen', suppressedReason: null });
  await db.update(heartbeatActions).set({ nextRunAt: now, updatedAt: now }).where(eq(heartbeatActions.name, PROPOSE_ACTION));
  return null;
}

export async function callOff(id: string): Promise<void> {
  const r = await one(id);
  const t = readThinking(r?.proposedActions);
  if (t?.state === 'thinking') await deleteFromExtracted('jkai-core', `${API}?ref=${encodeURIComponent(id)}`, { timeoutMs: TIMEOUT_MS });
  if (t?.state === 'asked' || t?.state === 'thinking') await keep(id, withoutThinking);
}

/** He has handed a step to jkai. The note counts as useful once something comes of it (`creditTaken`), not before. */
export async function takeStep(id: string, step: number, now = new Date()): Promise<string | null> {
  const r = await one(id);
  const t = readThinking(r?.proposedActions);
  const s = t?.proposal?.steps[step];
  if (!r || !t || s?.who !== 'jkai') return 'There is no such step.';
  await keep(id, (a) => {
    const live = readThinking(a) ?? t;
    return withThinking(a, { ...live, proposal: live.proposal && { ...live.proposal, steps: live.proposal.steps.map((x, i) => (i === step ? { ...x, takenAt: now.toISOString() } : x)) } });
  });
  return null;
}

/** How long a handed-over step is watched for. */
const TAKEN_FOR_MS = 30 * 86_400_000;

/**
 * A step he handed to jkai makes its note useful only when something has come of
 * it: a change made for him in that chat, or a plan from there carried through.
 * Offering a plan is not yet anything done.
 */
export async function creditTaken(now = new Date()): Promise<number> {
  const rows = await db
    .select({ id: daydreamThoughts.id, proposedActions: daydreamThoughts.proposedActions })
    .from(daydreamThoughts)
    .where(
      and(
        isNull(daydreamThoughts.feedback),
        gte(daydreamThoughts.updatedAt, new Date(now.getTime() - TAKEN_FOR_MS)),
        sql`jsonb_path_exists(coalesce(${daydreamThoughts.proposedActions}, '[]'::jsonb), '$[*] ? (@.kind == "thinking" && @.payload like_regex "takenAt")')`,
      ),
    );
  let credited = 0;
  for (const r of rows) {
    const t = readThinking(r.proposedActions);
    const taken = (t?.proposal?.steps ?? []).flatMap((s) => (s.takenAt ? [s.takenAt] : [])).sort()[0];
    if (!t?.threadId || !taken) continue;
    const since = new Date(taken);
    const [[act], [plan]] = await Promise.all([
      db
        .select({ id: jkaiAct.id })
        .from(jkaiAct)
        .where(and(eq(jkaiAct.conversationId, t.threadId), eq(jkaiAct.state, 'done'), eq(jkaiAct.attended, true), ne(jkaiAct.tool, 'plan_offer'), gte(jkaiAct.at, since)))
        .limit(1),
      db
        .select({ id: jkaiPlan.id })
        .from(jkaiPlan)
        .where(and(sql`${jkaiPlan.origin}->>'thread' = ${t.threadId}`, eq(jkaiPlan.state, 'done'), gte(jkaiPlan.endedAt, since)))
        .limit(1),
    ]);
    if (!act && !plan) continue;
    await recordFeedback(r.id, 'useful', undefined, 'action');
    credited++;
  }
  return credited;
}
