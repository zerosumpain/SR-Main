// src/lib/brain/ambitions.server.ts
//
// The store of ambitions (`jkai_ambition`, `jkai_ambition_log`). His sentence is
// written here as he typed it and by nothing else (rule 1). Rows are read from
// the table every time and changed under a row lock: two processes run.

import { and, asc, desc, eq, gte, inArray, isNotNull, isNull, lte, ne, or, sql, type SQL } from 'drizzle-orm';
import { db } from '$lib/db';
import { conversations, daydreamThoughts, jkaiAct, jkaiAmbition, jkaiAmbitionLog, jkaiPlan, jkaiPlanStep, jkaiRun } from '$lib/db/schema';
import {
  ASK_AFTER, AmbitionError, BASE_HOURS, DONE_ASK, SOONEST_HOURS, STILL_ASK, UNDONE_TOO_OFTEN, assertRoom, asksForHim, keptWords, leftAlone, linesOf, mayAsk, nextGround, onlyHe, restedItself, saysNo, saysYes, standingAsked, viewOf, withStandard,
  type Ambition, type Ask, type Under,
} from './ambitions';
import { didWords } from './did';
import type { PlanDetail } from './grant.server';
import { endRun, readRun } from './runs.server';
import type { AmbitionLog, AmbitionPage, AmbitionState, AmbitionView, PlanView, Standing } from './types';

export { AmbitionError };

type Row = typeof jkaiAmbition.$inferSelect;
type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];

export function toAmbition(r: Row): Ambition {
  return {
    id: r.id,
    words: r.words,
    state: r.state as AmbitionState,
    ground: r.ground as Ambition['ground'],
    under: (r.under ?? {}) as Under,
    may: withStandard(Array.isArray(r.may) ? (r.may as Standing[]) : []),
    conversationId: r.conversationId,
    everyHours: r.everyHours,
    lastLookAt: r.lastLookAt,
    nextLookAt: r.nextLookAt,
    createdAt: r.createdAt,
    endedAt: r.endedAt,
  };
}

export async function getAmbition(id: string): Promise<Ambition | null> {
  const [row] = await db.select().from(jkaiAmbition).where(eq(jkaiAmbition.id, id)).limit(1);
  return row ? toAmbition(row) : null;
}

export async function listAmbitions(o: { states?: readonly AmbitionState[] } = {}): Promise<Ambition[]> {
  const rows = await db
    .select()
    .from(jkaiAmbition)
    .where(o.states ? inArray(jkaiAmbition.state, [...o.states]) : undefined)
    .orderBy(asc(jkaiAmbition.createdAt));
  return rows.map(toAmbition);
}

export interface LogRef {
  href?: string;
  undo?: number;
  [key: string]: unknown;
}

export interface Entry {
  kind: AmbitionLog['kind'];
  text: string;
  ref?: LogRef;
}

const rowOfEntry = (ambitionId: string, e: Entry) => ({ ambitionId, kind: e.kind, text: e.text, ref: e.ref ?? null });

export async function logAmbition(id: string, kind: AmbitionLog['kind'], text: string, ref?: LogRef): Promise<void> {
  await db.insert(jkaiAmbitionLog).values(rowOfEntry(id, { kind, text, ref }));
}

type Patch = Partial<typeof jkaiAmbition.$inferInsert>;

/** One change to one ambition, worked out from the row as it is now and held while it is written. */
export async function changeAmbition(id: string, work: (a: Ambition, tx: Tx) => Promise<{ patch?: Patch; log?: Entry[] } | null>): Promise<Ambition> {
  return db.transaction(async (tx) => {
    const [row] = await tx.select().from(jkaiAmbition).where(eq(jkaiAmbition.id, id)).for('update');
    if (!row) throw new AmbitionError('That ambition is not there.', 404);
    const done = await work(toAmbition(row), tx);
    if (!done) return toAmbition(row);
    const [after] = done.patch
      ? await tx.update(jkaiAmbition).set({ ...done.patch, updatedAt: new Date() }).where(eq(jkaiAmbition.id, id)).returning()
      : [row];
    if (done.log?.length) await tx.insert(jkaiAmbitionLog).values(done.log.map((e) => rowOfEntry(id, e)));
    return toAmbition(after);
  });
}

/** Held by whoever is adding to the active ones, so two at once cannot make six. */
const roomLock = (tx: Tx) => tx.execute(sql`SELECT pg_advisory_xact_lock(hashtext('jkai-ambitions'))`);

async function assertRoomIn(tx: Tx, but?: string): Promise<void> {
  const active = await tx
    .select({ words: jkaiAmbition.words })
    .from(jkaiAmbition)
    .where(and(eq(jkaiAmbition.state, 'active'), but ? ne(jkaiAmbition.id, but) : undefined))
    .orderBy(asc(jkaiAmbition.createdAt));
  assertRoom(active.map((a) => a.words));
}

export async function sayAmbition(raw: string, o: { thread?: string } = {}): Promise<Ambition> {
  const words = keptWords(raw);
  const now = new Date();
  return db.transaction(async (tx) => {
    await roomLock(tx);
    // Said twice is one ambition.
    const [had] = await tx.select().from(jkaiAmbition).where(and(eq(jkaiAmbition.words, words), eq(jkaiAmbition.state, 'active'))).limit(1);
    if (had) return toAmbition(had);
    await assertRoomIn(tx);
    const held = await tx.select({ ground: jkaiAmbition.ground, state: jkaiAmbition.state }).from(jkaiAmbition);
    const [thread] = o.thread ? await tx.select({ id: conversations.id }).from(conversations).where(eq(conversations.id, o.thread)).limit(1) : [];
    const [row] = await tx
      .insert(jkaiAmbition)
      .values({ id: crypto.randomUUID(), words, ground: nextGround(held), under: { touchedAt: now.toISOString() }, conversationId: thread?.id ?? null, nextLookAt: now })
      .returning();
    await tx.insert(jkaiAmbitionLog).values(rowOfEntry(row.id, { kind: 'said', text: words }));
    return toAmbition(row);
  });
}

/** He did something for it: the silence is over and the usual rhythm is back. */
function attended(a: Ambition, under: Under, now: Date): Patch {
  const soonest = new Date((a.lastLookAt ?? now).getTime() + BASE_HOURS * 3_600_000);
  return {
    under: { ...under, ignored: 0, touchedAt: now.toISOString() },
    everyHours: BASE_HOURS,
    nextLookAt: a.nextLookAt && a.nextLookAt > soonest ? soonest : a.nextLookAt,
  };
}

export async function touchAmbition(id: string, now = new Date()): Promise<Ambition> {
  return changeAmbition(id, async (a) => ({ patch: attended(a, a.under, now) }));
}

export async function rewordAmbition(id: string, raw: string): Promise<Ambition> {
  const words = keptWords(raw);
  const now = new Date();
  return changeAmbition(id, async (a) => {
    if (words === a.words) return null;
    // The outside question was worded from the old sentence, unless it is his own.
    const under = a.under.outsideHis ? a.under : { ...a.under, outside: undefined, webAt: undefined };
    return { patch: { ...attended(a, under, now), words, nextLookAt: now }, log: [{ kind: 'said', text: words }] };
  });
}

const STATE_SAID: Record<AmbitionState, string> = {
  active: 'You woke this one.',
  resting: 'You rested this one.',
  met: 'You marked this one met.',
  dropped: 'You dropped this one.',
};

/** The "do you still want this" question is over once he has moved it himself. */
const settledStill = (asks: Ask[] | undefined): Ask[] | undefined =>
  asks?.map((q) => (q.id === STILL_ASK.id && q.state === 'him' ? { ...q, state: 'known' } : q));

function moved(a: Ambition, under: Under, state: AmbitionState, now: Date): Patch {
  const ended = state === 'met' || state === 'dropped';
  return {
    ...attended(a, { ...under, asks: settledStill(under.asks) }, now),
    state,
    nextLookAt: state === 'active' ? now : null,
    endedAt: ended ? now : null,
  };
}

/**
 * Stops every plan this picks that is not over yet, inside the caller's
 * transaction. A step in hand is left to finish. The caller ends each run after.
 */
export async function stopPlansIn(tx: Tx, which: SQL, now: Date): Promise<Array<{ id: string; title: string; runId?: string }>> {
  const rows = await tx
    .update(jkaiPlan)
    .set({ state: 'stopped', endedAt: now, updatedAt: now, detail: sql`${jkaiPlan.detail} || '{"asks":null}'::jsonb` })
    .where(and(which, inArray(jkaiPlan.state, ['offered', 'running', 'waiting'])))
    .returning({ id: jkaiPlan.id, title: jkaiPlan.title, detail: jkaiPlan.detail });
  if (rows.length) {
    await tx
      .update(jkaiPlanStep)
      .set({ state: 'skipped', endedAt: now })
      .where(and(inArray(jkaiPlanStep.planId, rows.map((r) => r.id)), inArray(jkaiPlanStep.state, ['todo', 'waiting'])));
  }
  return rows.map((r) => ({ id: r.id, title: r.title, runId: (r.detail as PlanDetail | null)?.runId }));
}

/** An ambition he has rested, met or dropped takes its plans with it: nothing goes on being done for it. */
const plansEnded = (plans: ReadonlyArray<{ id: string; title: string }>): Entry[] =>
  plans.map((p) => ({ kind: 'state', text: `Stopped with it: ${p.title}`, ref: { planId: p.id } }));

const endRuns = (plans: ReadonlyArray<{ runId?: string }>) =>
  Promise.all(plans.map((p) => (p.runId ? endRun(p.runId, { state: 'stopped', detail: 'You stopped it' }) : null)));

export async function setAmbitionState(id: string, state: AmbitionState): Promise<Ambition> {
  const now = new Date();
  let plans: Awaited<ReturnType<typeof stopPlansIn>> = [];
  const after = await changeAmbition(id, async (a, tx) => {
    if (a.state === state) return null;
    if (state === 'active') {
      await roomLock(tx);
      await assertRoomIn(tx, id);
    } else plans = await stopPlansIn(tx, eq(jkaiPlan.ambitionId, id), now);
    return { patch: moved(a, a.under, state, now), log: [{ kind: 'state', text: STATE_SAID[state] }, ...plansEnded(plans)] };
  });
  await endRuns(plans);
  return flowsFollow(after, state);
}

/** `only` this workflow is stopped; `untried`: only what waking has not had its go at. */
type Which = { only?: string; untried?: boolean };

/** What is being switched off or on for each ambition, one press after another. */
const following = new Map<string, Promise<void>>();
/** His press waits this long for it to finish, so the page he sees next says so. Past that it goes on by itself. */
const WAIT_MS = 8_000;

/**
 * What was made for it stops when he rests or ends it, and what resting stopped
 * comes back when he wakes it. Each is written down; none of it holds up his press.
 */
async function flowsFollow(a: Ambition, state: AmbitionState, o: Which = {}): Promise<Ambition> {
  const next = (following.get(a.id) ?? Promise.resolve())
    .then(() => follow(a.id, state, o))
    .catch((err) => console.error('[brain] what was made for an ambition did not follow it:', err instanceof Error ? err.message : err));
  following.set(a.id, next);
  void next.then(() => following.get(a.id) === next && following.delete(a.id));
  let timer: ReturnType<typeof setTimeout> | undefined;
  await Promise.race([next, new Promise<void>((done) => (timer = setTimeout(done, WAIT_MS)))]);
  clearTimeout(timer);
  return a;
}

async function follow(id: string, state: AmbitionState, o: Which): Promise<void> {
  // He may have pressed something else since. That press has its own turn after this one.
  const still = async () => (await db.select({ state: jkaiAmbition.state }).from(jkaiAmbition).where(eq(jkaiAmbition.id, id)).limit(1))[0]?.state === state;
  // When asked for: these load the tools, and the tools read this file as they load.
  const { pausedFor, switchOffFor, triedToWake } = await import('./flows.server');
  if (state === 'active') {
    const { takeBack } = await import('./acts.server');
    for (const f of await pausedFor(id, { untried: o.untried })) {
      if (!(await still())) return;
      await triedToWake(f.act);
      if (f.since) {
        await logAmbition(id, 'act', `Left as it is, because when it runs has been changed since: ${f.title}`);
        continue;
      }
      const r = await takeBack(f.act, { quiet: true });
      // Another process carried this on: it has written it down.
      if (!r.ok && r.already) continue;
      await logAmbition(id, 'act', r.ok ? `Switched back on with it: ${f.title}` : `I could not switch this back on: ${f.title}. ${r.reason}`);
    }
    return;
  }
  for (const f of await switchOffFor(id, state, still, o.only)) {
    await logAmbition(id, 'act', f.ok ? `Switched off with it: ${f.title}` : `I could not switch this off, so it is still running: ${f.title}${f.why ? `. ${f.why}` : ''}`, f.act === null ? undefined : { undo: f.act });
  }
}

/** This was built or switched on for it just now. If he rested or ended it meanwhile, it stops too: it, and nothing he has put back since. */
export async function flowsCatchUp(id: string, workflowId: string): Promise<void> {
  const a = await getAmbition(id);
  if (a && a.state !== 'active' && !restedItself(a)) await flowsFollow(a, a.state, { only: workflowId });
}

/** Switching several back on takes minutes, and a release in the middle left the rest off. Once, as a process starts. */
export async function wakeTheRest(): Promise<void> {
  const { halfAwake } = await import('./flows.server');
  for (const id of await halfAwake()) {
    const a = await getAmbition(id);
    if (a?.state === 'active') await flowsFollow(a, 'active', { untried: true });
  }
}

export async function answerAsk(id: string, askId: string, raw: string): Promise<Ambition> {
  const answer = raw.trim().slice(0, 2000);
  if (!answer) throw new AmbitionError('Say your answer.');
  const now = new Date();
  let went: AmbitionState | null = null;
  let plans: Awaited<ReturnType<typeof stopPlansIn>> = [];
  const after = await changeAmbition(id, async (a, tx) => {
    const ask = a.under.asks?.find((q) => q.id === askId);
    if (!ask) throw new AmbitionError('That question is not there any more.', 404);
    if (ask.state === 'known') throw new AmbitionError('That one has been answered.', 409);
    const under: Under = { ...a.under, asks: a.under.asks!.map((q) => (q.id === askId ? { ...q, state: 'known', answer, by: 'him' } : q)) };
    const log: Entry[] = [{ kind: 'answer', text: `${ask.text} You said: ${answer}` }];
    // Only he ends an ambition, and only these two answers of his move one.
    const to: AmbitionState | null =
      askId === DONE_ASK.id && saysYes(answer) ? 'met' : askId === STILL_ASK.id && a.state === 'resting' && !saysNo(answer) ? 'active' : null;
    const standing = a.may.find((s) => s.id === standingAsked(askId));
    if (standing) {
      const on = saysYes(answer);
      const may = on ? a.may.map((s) => (s === standing ? { ...s, on, undone: 0 } : s)) : a.may;
      return { patch: { ...attended(a, under, now), may }, log: [...log, { kind: 'state', text: on ? `Turned on: ${standing.label}` : `I go on asking first: ${standing.label}` }] };
    }
    if (!to) return { patch: { ...attended(a, under, now), ...(a.state === 'active' ? { nextLookAt: now } : {}) }, log };
    if (to === 'active') {
      await roomLock(tx);
      await assertRoomIn(tx, id);
    } else plans = await stopPlansIn(tx, eq(jkaiPlan.ambitionId, id), now);
    went = to;
    return { patch: moved(a, under, to, now), log: [...log, { kind: 'state', text: STATE_SAID[to] }, ...plansEnded(plans)] };
  });
  await endRuns(plans);
  // It had rested by itself and he does not want it: it stays at rest, and now so does what runs for it.
  if (!went && askId === STILL_ASK.id && after.state === 'resting' && saysNo(answer)) return flowsFollow(after, 'resting');
  return went ? flowsFollow(after, went) : after;
}

export async function setMay(id: string, standingId: string, on: boolean): Promise<Ambition> {
  const now = new Date();
  return changeAmbition(id, async (a) => {
    const standing = a.may.find((s) => s.id === standingId);
    if (!standing) throw new AmbitionError('That is not there any more.', 404);
    const may = a.may.map((s) => (s.id === standingId ? { ...s, on, ...(on ? { undone: 0 } : {}) } : s));
    return { patch: { ...attended(a, a.under, now), may }, log: [{ kind: 'state', text: `${on ? 'Turned on' : 'Turned off'}: ${standing.label}` }] };
  });
}

/**
 * He took something back that was done for an ambition. It goes in the record, and
 * the second time it was something jkai did without asking, that is turned off.
 */
export async function noteTakenBack(act: { ambitionId: string; planId: string | null; stepId: string | null; tool: string; args?: unknown }): Promise<void> {
  const [plan] = act.planId ? await db.select({ approval: jkaiPlan.approval }).from(jkaiPlan).where(eq(jkaiPlan.id, act.planId)).limit(1) : [];
  const [step] = act.stepId ? await db.select({ title: jkaiPlanStep.title }).from(jkaiPlanStep).where(eq(jkaiPlanStep.id, act.stepId)).limit(1) : [];
  const unasked = byOf(plan?.approval) === 'standing';
  const now = new Date();
  await changeAmbition(act.ambitionId, async (a) => {
    const log: Entry[] = [{ kind: 'act', text: `You took back: ${step?.title ?? didWords(act.tool, (act.args ?? {}) as Record<string, unknown>) ?? act.tool.replace(/_/g, ' ')}`, ref: act.planId ? { planId: act.planId } : undefined }];
    const may = a.may.map((s) => {
      if (!unasked || !s.on || s.tool !== act.tool) return s;
      const undone = (s.undone ?? 0) + 1;
      if (undone >= UNDONE_TOO_OFTEN) log.push({ kind: 'state', text: `You have taken this back twice, so I ask again from now on: ${s.label}` });
      return { ...s, undone, on: undone < UNDONE_TOO_OFTEN };
    });
    return { patch: { ...attended(a, a.under, now), ...(unasked ? { may } : {}) }, log };
  });
}

/** One more thing he said yes to is done. After a few of the same, none taken back, it asks once whether to go on asking. */
export async function askToGoOn(ambitionId: string): Promise<void> {
  const did = await db
    .select({ tool: jkaiAct.tool, undoneAt: jkaiAct.undoneAt, approval: jkaiPlan.approval })
    .from(jkaiAct)
    .innerJoin(jkaiPlan, eq(jkaiPlan.id, jkaiAct.planId))
    .where(and(eq(jkaiAct.ambitionId, ambitionId), eq(jkaiAct.state, 'done')));
  const now = new Date();
  await changeAmbition(ambitionId, async (a) => {
    if (a.state !== 'active') return null;
    const ready = a.may.find((s) => {
      const his = did.filter((d) => d.tool === s.tool && byOf(d.approval) !== 'standing');
      return !s.on && !s.undone && his.length >= ASK_AFTER && !his.some((d) => d.undoneAt) && !a.under.asks?.some((q) => q.id === mayAsk(s).id);
    });
    if (!ready) return null;
    const ask = mayAsk(ready);
    return { patch: { under: { ...a.under, asks: [...(a.under.asks ?? []), { ...ask, state: 'him', at: now.toISOString() }] } }, log: [{ kind: 'state', text: `Asked you: ${ask.text}` }] };
  });
}

/**
 * Something has come of a plan, so it is looked at again, though never sooner
 * after the last look than any look may ask for.
 */
export async function askForLook(id: string, now = new Date()): Promise<void> {
  const soonest = sql`greatest(${now.toISOString()}::timestamptz, ${jkaiAmbition.lastLookAt} + make_interval(hours => ${SOONEST_HOURS}))`;
  await db
    .update(jkaiAmbition)
    .set({ nextLookAt: sql`least(${jkaiAmbition.nextLookAt}, ${soonest})` })
    .where(and(eq(jkaiAmbition.id, id), eq(jkaiAmbition.state, 'active')));
}

/** The question he words himself for the outside. Cleared by sending nothing. */
export async function setOutside(id: string, raw: string): Promise<Ambition> {
  const outside = raw.trim().slice(0, 600);
  const now = new Date();
  return changeAmbition(id, async (a) => ({
    patch: attended(a, { ...a.under, outside: outside || undefined, outsideHis: outside ? true : undefined, webAt: undefined }, now),
    log: [{ kind: 'state', text: outside ? `You set what may be looked up: ${outside}` : 'You cleared what may be looked up.' }],
  }));
}

/** Something he said in chat, as jkai noted it. It never ends an ambition. */
export async function noteFromChat(id: string, o: { kind: 'limit' | 'answer' | 'close'; text: string; ask?: string; thread: string }): Promise<Ambition> {
  const text = o.text.replace(/\s+/g, ' ').trim().slice(0, 400);
  if (!text) throw new AmbitionError('Say what he said.');
  const now = new Date();
  return changeAmbition(id, async (a) => {
    let under: Under = { ...a.under, noted: [...(a.under.noted ?? []), text].slice(-20) };
    if (o.kind === 'limit') {
      under.limits = [a.under.limits, text].filter(Boolean).join('; ').slice(-600);
    } else {
      const ask = a.under.asks?.find((q) => q.id === o.ask && q.state !== 'known');
      if (!ask) throw new AmbitionError('There is no open question by that id.', 404);
      if (onlyHe(ask.id)) throw new AmbitionError('That one is for him to answer on his list.', 409);
      under = { ...under, asks: a.under.asks!.map((q) => (q.id === ask.id ? { ...q, state: 'known', answer: text, by: 'jkai' } : q)) };
    }
    return {
      patch: { ...attended(a, under, now), ...(a.state === 'active' ? { nextLookAt: now } : {}) },
      log: [{ kind: 'answer', text: `From your chat: ${text}`, ref: { href: `/jkai?c=${encodeURIComponent(o.thread)}` } }],
    };
  });
}

/** Never looked at first, then the longest since its last look. */
export async function dueAmbition(now: Date): Promise<Ambition | null> {
  const [row] = await db
    .select()
    .from(jkaiAmbition)
    .where(and(eq(jkaiAmbition.state, 'active'), or(isNull(jkaiAmbition.nextLookAt), lte(jkaiAmbition.nextLookAt, now))))
    .orderBy(sql`${jkaiAmbition.lastLookAt} ASC NULLS FIRST`, asc(jkaiAmbition.nextLookAt), asc(jkaiAmbition.createdAt))
    .limit(1);
  return row ? toAmbition(row) : null;
}

/**
 * The active ones, for an engine to read. Soft: when they cannot be read there
 * are none, and everything runs as it does with none said.
 */
export async function activeNow(): Promise<Ambition[]> {
  try {
    return await listAmbitions({ states: ['active'] });
  } catch (err) {
    console.error('[brain] the ambitions not read:', err instanceof Error ? err.message : err);
    return [];
  }
}

export async function ambitionLines(): Promise<string> {
  return linesOf(await listAmbitions({ states: ['active'] }));
}

const byOf = (approval: unknown): string | undefined => (approval as { by?: string } | null)?.by;

/**
 * How long it has been talking to nobody: what it told or asked him that he left
 * alone, a round-up at a time, counted from the last thing he did for it. A yes to a plan is something
 * done, and so is asking for another in its place. One he turned down, or never
 * answered, is one more thing left alone.
 */
export async function silenceOf(a: Ambition, now: Date): Promise<{ ignored: number; touchedAt: string | undefined }> {
  const [found, plans] = await Promise.all([
    db.select({ at: jkaiAmbitionLog.at }).from(jkaiAmbitionLog).where(and(eq(jkaiAmbitionLog.ambitionId, a.id), eq(jkaiAmbitionLog.kind, 'found'))),
    db
      .select({ state: jkaiPlan.state, createdAt: jkaiPlan.createdAt, approvedAt: jkaiPlan.approvedAt, approval: jkaiPlan.approval, endedAt: jkaiPlan.endedAt, detail: jkaiPlan.detail })
      .from(jkaiPlan)
      .where(eq(jkaiPlan.ambitionId, a.id)),
  ]);
  const swapped = (p: (typeof plans)[number]) => (p.detail as PlanDetail).declined === 'replaced';
  const did = plans.map((p) => (swapped(p) ? p.endedAt : byOf(p.approval) === 'standing' ? null : p.approvedAt)).filter((d): d is Date => !!d);
  const touched = Math.max(0, ...did.map((d) => d.getTime()), a.under.touchedAt ? Date.parse(a.under.touchedAt) : 0);
  const touchedAt = touched ? new Date(touched).toISOString() : undefined;
  const told = [
    ...found.map((f) => f.at),
    ...(a.under.asks ?? []).filter((q) => q.state === 'him').map((q) => q.at),
    ...plans.filter((p) => !p.approvedAt && !swapped(p)).map((p) => p.createdAt),
  ];
  return { ignored: leftAlone(told, touchedAt, now), touchedAt };
}

/** Each with its computed line. */
export async function viewsOf(all: readonly Ambition[], now = new Date()): Promise<AmbitionView[]> {
  if (!all.length) return [];
  const ids = all.map((a) => a.id);
  const [running, open] = await Promise.all([
    // A plan resting between its steps is not at work, and its run says so.
    db
      .select({ id: jkaiRun.ambitionId })
      .from(jkaiRun)
      .where(and(inArray(jkaiRun.ambitionId, ids), eq(jkaiRun.state, 'running'), gte(jkaiRun.aliveUntil, now))),
    db.select({ id: jkaiPlan.ambitionId, detail: jkaiPlan.detail }).from(jkaiPlan).where(and(inArray(jkaiPlan.ambitionId, ids), inArray(jkaiPlan.state, ['offered', 'waiting']))),
  ]);
  const has = (rows: Array<{ id: string | null }>, id: string) => rows.some((r) => r.id === id);
  const asked = open.filter((p) => (p.detail as PlanDetail).asks?.kind === 'words');
  return all.map((a) => viewOf(a, now, { working: has(running, a.id), offered: has(open, a.id), asked: has(asked, a.id) }));
}

export async function viewOfId(id: string): Promise<AmbitionView | null> {
  const a = await getAmbition(id);
  return a ? (await viewsOf([a]))[0] : null;
}

/** Every question of an ambition's that is waiting for him, for the one list. */
export async function asksWaiting(): Promise<Array<{ ambitionId: string; words: string; ask: Ask; by: string | null }>> {
  const all = await listAmbitions({ states: ['active', 'resting'] });
  return all.flatMap((a) =>
    asksForHim(a).map((ask) => ({
      ambitionId: a.id,
      words: a.words,
      ask,
      // His answer is holding something up only where there is a day to meet.
      by: onlyHe(ask.id) ? null : (a.under.measure?.by ?? null),
    })),
  );
}

/** The page as he opens it. Opening it is attention, so the silence starts again. */
export async function openAmbitionPage(id: string, now = new Date()): Promise<AmbitionPage | null> {
  const a = await getAmbition(id);
  if (!a) return null;
  const stale = !a.under.touchedAt || now.getTime() - Date.parse(a.under.touchedAt) > 86_400_000;
  if (a.state === 'active' && (stale || a.under.ignored || a.everyHours > BASE_HOURS)) await touchAmbition(id, now);
  return loadAmbitionPage(id, now);
}

const LOG_SHOWN = 60;
const PLANS_SHOWN = 8;
const OPEN_PLAN = ['offered', 'running', 'waiting'];

async function plansOf(id: string): Promise<PlanView[]> {
  // When asked for: the plans write to this store, so they read this file as they load.
  const { loadPlan } = await import('./plans.server');
  const rows = await db.select({ id: jkaiPlan.id, state: jkaiPlan.state }).from(jkaiPlan).where(eq(jkaiPlan.ambitionId, id)).orderBy(desc(jkaiPlan.createdAt)).limit(30);
  const open = (s: string) => (OPEN_PLAN.includes(s) ? 0 : 1);
  const views = await Promise.all(rows.sort((a, b) => open(a.state) - open(b.state)).slice(0, PLANS_SHOWN).map((p) => loadPlan(p.id)));
  return views.filter((p): p is PlanView => !!p);
}

export async function loadAmbitionPage(id: string, now = new Date()): Promise<AmbitionPage | null> {
  const a = await getAmbition(id);
  if (!a) return null;
  const [[ambition], log, plans, steps, runs, notes, undoable, flows] = await Promise.all([
    viewsOf([a], now),
    db.select().from(jkaiAmbitionLog).where(eq(jkaiAmbitionLog.ambitionId, id)).orderBy(desc(jkaiAmbitionLog.at), desc(jkaiAmbitionLog.id)).limit(LOG_SHOWN),
    plansOf(id),
    import('./plans.server').then((m) => m.planSteps(now)),
    db.select().from(jkaiRun).where(eq(jkaiRun.ambitionId, id)).orderBy(desc(jkaiRun.startedAt)).limit(20),
    db
      .select({ id: daydreamThoughts.id, title: daydreamThoughts.title, at: daydreamThoughts.createdAt })
      .from(daydreamThoughts)
      .where(eq(daydreamThoughts.ambitionId, id))
      .orderBy(desc(daydreamThoughts.createdAt))
      .limit(10),
    db.select({ id: jkaiAct.id }).from(jkaiAct).where(and(eq(jkaiAct.ambitionId, id), eq(jkaiAct.state, 'done'), isNotNull(jkaiAct.undo), isNull(jkaiAct.undoneAt))),
    import('./flows.server').then((m) => m.flowsFor(id)),
  ]);
  const canUndo = new Set(undoable.map((a) => a.id));
  return {
    ambition,
    log: log.map((r) => {
      const ref = (r.ref ?? {}) as LogRef;
      return {
        at: r.at.toISOString(),
        kind: r.kind as AmbitionLog['kind'],
        text: r.text,
        ...(typeof ref.href === 'string' ? { href: ref.href } : {}),
        ...(typeof ref.undo === 'number' && canUndo.has(ref.undo) ? { undo: ref.undo } : {}),
      };
    }),
    plans,
    runs: runs.reverse().map((r) => readRun(r, now)),
    next: [
      ...steps.filter((s) => s.ambitionId === id),
      ...(ambition.nextLookAt ? [{ id: `look:${id}`, ambitionId: id, title: 'The next look', detail: null, at: ambition.nextLookAt, waits: 'time' as const, planId: null }] : []),
    ],
    notes: notes.map((n) => ({ id: n.id, title: n.title, at: n.at.toISOString(), href: `/jkai/daydreams?note=${encodeURIComponent(n.id)}` })),
    flows,
  };
}
