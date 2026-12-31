// src/lib/daydream/looks.server.ts
//
// Daydream at work: what is on the table this minute, the queue as it is ranked
// now, and the looks of the last two weeks. OWNER ONLY, as all of the hub is.
// Loading it changes nothing and calls no model.

import { and, desc, eq, inArray, isNotNull, or, sql } from 'drizzle-orm';
import { db } from '$lib/db';
import { appSettings, daydreamThoughts, heartbeatActions, heartbeatPulses, sourceBacklog } from '$lib/db/schema';
import { deleteSetting, setSetting } from '$lib/server/models/settings';
import { LOOK_GONE_MS, daysLeft, questionLook, readLook, type Look, type LookNow, type Step } from './looks';
import { fromOf, sourceHref } from './mail-room';
import { COLUMNS, loadQueue, read, toItem, type QueueRow } from './mail-room.server';
import type { SubjectWords } from './engine';
import { seatsFirst, type Points, type Ranked } from './rank';
import { nextLookAt } from './pace.server';
import { loadTally } from './joined/joined.server';
import { START, TIES, TIE_LABEL, liftOf } from './joined/lift';
import { questionLabel } from './think/notes';
import { errMsg } from './types';

const NOW_KEY = 'daydream.now';
export const MAIL_ACTION = 'daydream-mail';
export const JOINED_ACTION = 'daydream-joined';
export const HERE_ACTION = 'daydream-here';
export const HABITS_ACTION = 'daydream-habits';
const QUESTION_ACTION = 'daydream-think';
const LOOKING = [MAIL_ACTION, JOINED_ACTION, QUESTION_ACTION];

/** Says what is on the table while a cycle runs. Showing it must never stop the work. */
export async function openLook(start: Omit<LookNow, 'at' | 'steps'>, now = new Date()): Promise<{ step: (s: Step) => void; checking: (title: string) => void; close: () => Promise<void> }> {
  const live: LookNow = { ...start, at: now.toISOString(), steps: [] };
  const say = (what: () => Promise<unknown>) => what().catch((err: unknown) => console.error('[daydream] the look on the table not shown:', errMsg(err)));
  await say(() => setSetting(NOW_KEY, live));
  // One after another, so a slow write never lands on a later one, or after the end.
  let last: Promise<unknown> = Promise.resolve();
  return {
    step(s) {
      live.steps = [...live.steps, s];
      const shot = { ...live };
      last = last.then(() => say(() => setSetting(NOW_KEY, shot)));
    },
    checking(title) {
      live.checking = title;
      const shot = { ...live };
      last = last.then(() => say(() => setSetting(NOW_KEY, shot)));
    },
    async close() {
      await last;
      await say(() => deleteSetting(NOW_KEY));
    },
  };
}

/** Straight from the table: the worker writes it, and this process would hold its own copy for half a minute. */
export async function loadNow(now = new Date()): Promise<LookNow | null> {
  const [row] = await db.select({ value: appSettings.value }).from(appSettings).where(eq(appSettings.key, NOW_KEY)).limit(1);
  const v = row?.value as LookNow | undefined;
  return v && Array.isArray(v.items) && now.getTime() - Date.parse(v.at) < LOOK_GONE_MS ? v : null;
}

export type Subject = SubjectWords;

/** The words `joined/shape.ts` has for the same three, so one thing has one name in the engine. */
const STREAM = { gmail: 'Email', gcal: 'Calendar', gdrive: 'Document' } as const;
const subjectOf = (i: QueueRow['item']): Subject =>
  ({ from: fromOf(i), says: i.facts?.summary ?? '', day: i.observedAt.slice(0, 10), href: sourceHref(i), stream: STREAM[i.source] });

async function subjects(ids: readonly string[]): Promise<Record<string, Subject>> {
  if (!ids.length) return {};
  const rows = await db.select(COLUMNS).from(sourceBacklog).where(and(read(), inArray(sourceBacklog.id, [...new Set(ids)])));
  return Object.fromEntries(rows.map(toItem).map((i) => [i.id, subjectOf(i)]));
}

/** What is on the table, in words. Asked for every few seconds while the page is open. */
export async function loadTable(now = new Date()): Promise<{ now: LookNow | null; subjects: Record<string, Subject> }> {
  const live = await loadNow(now);
  return { now: live, subjects: await subjects(live?.items.map((i) => i.id) ?? []) };
}

export interface QueueLine {
  id: string;
  older: boolean;
  /** Older ones on the same matter, which it speaks for. */
  more: number;
  score: number;
  points: Points;
  why: Ranked['why'];
}

export interface PastLook {
  id: number;
  at: string;
  seconds: number | null;
  model: string | null;
  /** The run's own line, when it went wrong. */
  error: string | null;
  look: Look;
}

export interface Working {
  now: LookNow | null;
  queue: { lines: QueueLine[]; seats: number; fresh: number; older: number; bands: Array<{ from: number; to: number; fresh: number; older: number }> };
  /** Days the back catalogue has left at this pace. */
  days: number | null;
  next: { mail: string | null; joined: string | null; mailId: string | null; said: string | null };
  looks: PastLook[];
  /** The last day: looks given, things looked at, and how many went into a note. */
  lately: { looks: number; things: number; kept: number };
  notes: Record<string, string>;
  subjects: Record<string, Subject>;
  /** How each kind of tie between two things has done, best first (`joined/lift.ts`). */
  record: Array<{ tie: string; start: number; now: number; acted: number; dismissed: number; passed: number }>;
}

/** The page is worth having without it. */
const recordOf = (now: Date): Promise<Working['record']> =>
  loadTally(now).then((t) => TIES.map((tie) => {
    const r = t.ties[tie];
    return { tie: TIE_LABEL[tie], start: START[tie], now: START[tie] * liftOf(r, t.all), acted: r?.acted ?? 0, dismissed: r?.dismissed ?? 0, passed: r?.passed ?? 0 };
  }).sort((a, b) => b.now - a.now)).catch((err: unknown) => { console.error('[daydream] the ties not counted:', errMsg(err)); return []; });

const SHOWN = 24;
/** Enough for a full day of all three kinds. */
const LOOKS = 48;

const lookPulses = (limit: number) =>
  db.select({ id: heartbeatPulses.id, name: heartbeatActions.name, ts: heartbeatPulses.ts, details: heartbeatPulses.details, ms: heartbeatPulses.durationMs })
    .from(heartbeatPulses).innerJoin(heartbeatActions, eq(heartbeatActions.id, heartbeatPulses.actionId))
    .where(or(
      and(inArray(heartbeatActions.name, [MAIL_ACTION, JOINED_ACTION, HERE_ACTION, HABITS_ACTION]), isNotNull(sql`${heartbeatPulses.details}->'look'`)),
      and(eq(heartbeatActions.name, QUESTION_ACTION), inArray(heartbeatPulses.outcome, ['ok', 'error'])),
    ))
    .orderBy(desc(heartbeatPulses.ts)).limit(limit);

function pastLook(p: Awaited<ReturnType<typeof lookPulses>>[number]): PastLook[] {
  const look = p.name === QUESTION_ACTION ? questionLook(p.details, (c, o) => questionLabel(c, o) ?? '') : readLook(p.details);
  const d = (p.details ?? {}) as { model?: unknown; error?: unknown };
  return look ? [{ id: p.id, at: p.ts.toISOString(), seconds: p.ms === null ? null : Math.round(p.ms / 1000), model: typeof d.model === 'string' ? d.model : null, error: typeof d.error === 'string' ? d.error : null, look }] : [];
}

/** The latest look that weighed anything, for the Inbox. Two small reads, where `loadWorking` ranks the whole queue. */
export async function loadLastLook(): Promise<{ look: PastLook; subjects: Record<string, Subject>; notes: Record<string, string> } | null> {
  const look = (await lookPulses(24)).flatMap(pastLook).find((l) => l.look.items.length + l.look.groups.length > 0);
  if (!look) return null;
  const ids = [...new Set(look.look.items.flatMap((i) => (i.noteId ? [i.noteId] : [])))];
  const [about, notes] = await Promise.all([subjects(look.look.items.map((i) => i.id)), noteTitles(ids)]);
  return { look, subjects: about, notes };
}

const noteTitles = async (ids: string[]): Promise<Record<string, string>> =>
  ids.length ? Object.fromEntries((await db.select({ id: daydreamThoughts.id, title: daydreamThoughts.title }).from(daydreamThoughts).where(inArray(daydreamThoughts.id, ids))).map((n) => [n.id, n.title])) : {};

export async function loadWorking(now = new Date()): Promise<Working> {
  const [live, queue, actions, pulses, record] = await Promise.all([
    loadNow(now),
    loadQueue(now),
    db.select({ id: heartbeatActions.id, name: heartbeatActions.name, config: heartbeatActions.config, nextRunAt: heartbeatActions.nextRunAt, cadenceSeconds: heartbeatActions.cadenceSeconds }).from(heartbeatActions).where(inArray(heartbeatActions.name, LOOKING)),
    lookPulses(400),
    recordOf(now),
  ]);
  const all = pulses.flatMap(pastLook);
  const looks = all.slice(0, LOOKS);
  const seats = seatsOf(actions.find((a) => a.name === MAIL_ACTION)?.config);
  const lines = seatsFirst(queue.rows, seats).slice(0, SHOWN);
  const noteIds = [...new Set(looks.flatMap((l) => l.look.items.flatMap((i) => (i.noteId ? [i.noteId] : []))))];
  const [notes, about, [lastMail]] = await Promise.all([
    noteTitles(noteIds),
    subjects([...looks.flatMap((l) => l.look.items.map((i) => i.id)), ...(live?.items.map((i) => i.id) ?? [])]),
    db.select({ outcome: heartbeatPulses.outcome, summary: heartbeatPulses.summary }).from(heartbeatPulses).innerJoin(heartbeatActions, eq(heartbeatActions.id, heartbeatPulses.actionId))
      .where(eq(heartbeatActions.name, MAIL_ACTION)).orderBy(desc(heartbeatPulses.ts)).limit(1),
  ]);
  const action = (name: string) => actions.find((a) => a.name === name);
  const iso = (d: Date | null | undefined) => d?.toISOString() ?? null;
  /** The wake it will really look at: with an ambition on, not the next one. */
  const nextOf = async (name: string) => { const a = action(name); return a ? iso(await nextLookAt(a)) : null; };
  const [nextMail, nextJoined] = await Promise.all([nextOf(MAIL_ACTION), nextOf(JOINED_ACTION)]);
  return {
    now: live,
    queue: {
      lines: lines.map((r) => ({ id: r.item.id, older: r.older, more: queue.repeats.get(r.item.id)?.length ?? 0, score: r.rank.score, points: r.rank.points, why: r.rank.why })),
      seats,
      fresh: queue.fresh,
      older: queue.older,
      bands: [80, 60, 40, 20, 0].map((from) => {
        const to = from === 80 ? 100 : from + 19;
        const inBand = queue.rows.filter((r) => r.rank.score >= from && r.rank.score <= to);
        return { from, to, fresh: inBand.filter((r) => !r.older).length, older: inBand.filter((r) => r.older).length };
      }),
    },
    days: queue.older ? daysLeft(queue.older, all, now) : null,
    next: { mail: nextMail, joined: nextJoined, mailId: action(MAIL_ACTION)?.id ?? null, said: lastMail?.outcome === 'skipped' ? lastMail.summary : null },
    looks,
    record,
    lately: all.filter((l) => now.getTime() - Date.parse(l.at) < 86_400_000).reduce((n, { look }) => {
      const things = [...look.items, ...look.groups];
      return { looks: n.looks + 1, things: n.things + things.length, kept: n.kept + things.filter((x) => x.came === 'note').length + (look.question?.notes ?? 0) };
    }, { looks: 0, things: 0, kept: 0 }),
    notes,
    subjects: { ...about, ...Object.fromEntries(lines.map((r) => [r.item.id, subjectOf(r.item)])) },
  };
}

/** Items in one look: twelve unless the action says otherwise, twenty at most. */
export const SEATS = 12;
export function seatsOf(config: unknown): number {
  const n = Number((config as { batch?: unknown } | null | undefined)?.batch ?? SEATS);
  return Number.isFinite(n) ? Math.max(1, Math.min(20, Math.round(n))) : SEATS;
}
