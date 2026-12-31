// src/lib/today/waiting.server.ts
//
// The reads and the answers behind the one list of what needs him (`waiting.ts`
// decides what each item says). OWNER ONLY: what jkai is asking, workflow errors and build
// briefs are all in here. Its callers are the phone's two routes under
// `/api/native/waiting`, behind `withDevice`, `/api/needs` for Drive's page,
// behind the owner's session, jkai's `needs_me` tools, and the counts.
//
// Every answer goes through the path the website's own button takes, so a yes
// from the phone and a yes from the desk leave the same record: the doctor's
// verdicts, the backlog's accepted brief, Claude Code's queue. A jkai turn is not answered here at all. The phone sends that to
// the chat, which is holding the turn.

import { createHash, randomUUID } from 'node:crypto';
import { sql } from 'drizzle-orm';
import { answerStep, approvePlan, approveStep, declinePlan, loadPlan, PlanError, plansForHim, seePlan, stopPlan } from '$lib/brain/plans.server';
import { connectorAttention } from '$lib/connectors/watch-store';
import { AmbitionError, answerAsk, asksWaiting } from '$lib/brain/ambitions.server';
import { isHeld } from '$lib/brain/hold.server';
import { loadJoined, reopenJoined } from '$lib/daydream/joined/joined.server';
import type { Stake } from '$lib/daydream/joined/shape';
import { loadDaydreamSummary } from '$lib/daydream/summary.server';
import { db } from '$lib/db';
import { OWNER_PRINCIPAL } from '$lib/server/area-predicates';
import { getFromExtracted, requestExtracted } from '$lib/server/extracted-app';
import { MAX_ATTEMPTS, getBacklogItem, listBacklog, saveBriefDraft, setParked, setPriority, updateBacklogItem } from '$lib/selfimprove/backlog';
import type { BacklogItemData } from '$lib/selfimprove/types';
import { lineBehind } from '$lib/site-review/ask';
import { answerItem, loadQueue, queueItem } from '$lib/site-review/queue.server';
import { loadWorkflowDay, workflowsAsking } from '$lib/workflows-client/day.server';
import { actOnDoctorFinding, doctorOverview } from '$lib/workflows-client/doctor-client';
import {
  TURNED_DOWN, ambitionItem, askingItem, proposalItem, assemble, bestIdeas, comingLines, connectionItem, documentItem, emailItem, flowItems, gateItem, ideaItem, ideaVersion, joinedItem, likeIt, mailIn, notPutOff, noteItem, readyItem, siteItem, splitPutOff, todoItem, withFixes,
  type GateRow, type NeedsList, type PaperAsk, type PaperDate, type WaitingItem, type WaitingList,
} from './waiting';
import { mailAsks, mailDates, markMailDone } from './mail-asks.server';
import { addTodo, backOn, isDay, londonDay, type NeedsState } from './needs-state';
import { changeNeedsState, loadNeedsState } from './needs-state.server';
import { SITE_NEEDS } from './site-needs.server';
import { DESK_HREF } from './today';

/** The best few. He can ask for more. */
export const IDEAS_SENT = 3;
const IDEAS_MAX = 30;
/** One slow source must not hold up a list he opened to answer something. */
const GIVE_UP_MS = 6000;
/** A front page waits less: what is late is named instead. */
const FRONT_PAGE_MS = 2500;
/** The app opens this in the browser, so it is a whole address. */
const DESK = `https://strangeramblings.com${DESK_HREF}`;
const GATE_KINDS = ['confirm', 'plan', 'clarify', 'secret_request'];

const said = (err: unknown): string => (err instanceof Error ? err.message : String(err));

function inTime<T>(p: Promise<T>, ms = GIVE_UP_MS): Promise<T> {
  let timer: ReturnType<typeof setTimeout>;
  const late = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error(`no answer in ${ms / 1000} seconds`)), ms);
  });
  return Promise.race([p, late]).finally(() => clearTimeout(timer));
}

/** The owner's turns that are holding for an answer, and those that died
 *  holding and have not been picked up again in the same conversation. */
async function openGates(): Promise<GateRow[]> {
  const res = await db.execute(sql`SELECT g.job_id, g.gate_key, g.kind, g.conversation_id, g.payload, g.opened_at, t.status
    FROM jkai_gates g JOIN jkai_turns t USING (job_id)
    WHERE g.principal_id = ${OWNER_PRINCIPAL} AND g.answered_at IS NULL AND g.consumed_at IS NULL
      AND g.kind IN (${sql.join(GATE_KINDS.map((k) => sql`${k}`), sql`, `)})
      AND t.status IN ('gated', 'running', 'interrupted')
      AND g.opened_at > now() - interval '2 days'
      AND NOT (t.status = 'interrupted' AND EXISTS (
        SELECT 1 FROM jkai_turns n WHERE n.conversation_id = t.conversation_id AND n.started_at > t.started_at))
    ORDER BY g.opened_at LIMIT 30`);
  return (res.rows as Array<Record<string, unknown>>).map((r) => {
    // The call's raw arguments ride along for the trace. The card already says
    // all of them, so the phone is not sent them twice.
    const { details: _details, ...payload } = (r.payload ?? {}) as Record<string, unknown>;
    return {
      jobId: String(r.job_id), key: String(r.gate_key), kind: String(r.kind), status: String(r.status),
      conversationId: r.conversation_id ? String(r.conversation_id) : null, payload, openedAt: new Date(r.opened_at as string).toISOString(),
    };
  });
}

/**
 * Answers a model is still working on, by item: a brief can take longer than
 * the phone, or Cloudflare, will hold a request open for. The work goes on
 * without them, a second tap joins it rather than paying for it twice, and the
 * list has the result when it lands.
 */
const underWay = new Map<string, Promise<WaitingReply>>();
const HOLD_MS = 70_000;
const asItStands = (item: WaitingItem): WaitingItem =>
  underWay.has(item.id) ? { ...item, detail: 'jkai is writing this up now', answers: [], writing: true } : item;

/** What his papers in Drive ask of him, and the dates in them. */
const papers = () => getFromExtracted<{ actions: PaperAsk[]; dates: PaperDate[] }>('drive', '/api/files/attention');

/** `held`: only what is held up, for a front page that says so in a line. It
 *  leaves out the slow and the long: the doctor's notes and the ideas. */
export async function loadWaiting(opts: { ideas?: number; held?: boolean; now?: Date } = {}): Promise<WaitingList> {
  return (await gather(opts)).list;
}

/**
 * Only what jkai itself is asking or has brought him: his questions, plans and
 * approvals, and what daydream found that goes together. For jkai's head on
 * every page ($lib/jkai-head), which asks once a minute and so may not cost what
 * the whole list does. Nothing marked quiet: these pages are read over a shoulder.
 */
export async function loadJkaiAsks(now = new Date()): Promise<{ asks: WaitingItem[]; found: WaitingItem[] }> {
  const read = <T>(what: string, p: Promise<T>, otherwise: T): Promise<T> =>
    inTime(p, FRONT_PAGE_MS).catch((err) => {
      console.error(`[waiting] ${what} not read:`, said(err));
      return otherwise;
    });
  const [gates, joined, state] = await Promise.all([
    read('what jkai is asking', openGates(), []),
    read('what goes together', loadJoined(now), []),
    read<NeedsState>('your to-dos', loadNeedsState(), { todos: [], later: {} }),
  ]);
  const on = (items: WaitingItem[]) => assemble(splitPutOff(items, state.later, now).on, { moreIdeas: 0, missing: [] }).items.filter((i) => !i.quiet);
  return { asks: on(gates.map((g) => gateItem(g, now)).filter((i): i is WaitingItem => !!i)), found: on(joined.filter((j) => !j.press?.done).map((j) => joinedItem(j))) };
}

/** The list and what is ahead: for Drive's page and jkai, and with `held` for the jkai front page, which wants it quickly. */
export async function loadNeeds(opts: { ideas?: number; held?: boolean; now?: Date } = {}): Promise<NeedsList> {
  const now = opts.now ?? new Date();
  const { list, asked, dates } = await gather({ ...opts, now });
  const ahead = await inTime(mailDates(now, asked)).catch((err) => {
    console.error('[waiting] the dates ahead not read:', said(err));
    list.missing.push('the dates ahead');
    return { coming: [], changed: [] };
  });
  return { ...list, coming: comingLines(dates, ahead.coming), changed: ahead.changed };
}

async function gather(opts: { ideas?: number; held?: boolean; now?: Date }): Promise<{ list: WaitingList; asked: Set<string>; dates: PaperDate[] }> {
  const now = opts.now ?? new Date();
  const wanted = Math.min(IDEAS_MAX, Math.max(1, Math.round(opts.ideas ?? IDEAS_SENT)));
  const missing: string[] = [];
  const later = <T>(read: () => Promise<T>, none: T): Promise<T> => (opts.held ? Promise.resolve(none) : read());
  const read = <T>(what: string, p: Promise<T>, otherwise: T): Promise<T> =>
    inTime(p, opts.held ? FRONT_PAGE_MS : GIVE_UP_MS).catch((err) => {
      console.error(`[waiting] ${what} not read:`, said(err));
      missing.push(what);
      return otherwise;
    });
  const [plans, gates, links, day, asking, doctor, ready, notes, joined, backlog, mail, paper, state, site, ambitions] = await Promise.all([
    read('jkai\u2019s plans', plansForHim(now), []),
    read('what jkai is asking', openGates(), []),
    read('your connections', connectorAttention().then((r) => r.items), []),
    read('your workflows', loadWorkflowDay(now), null),
    read('the workflows being built', workflowsAsking(), []),
    read('the workflow doctor', later(() => doctorOverview().then((o) => o.stories), []), []),
    read('what is ready to test', loadQueue(), []),
    read('daydream', later(() => loadDaydreamSummary({ limit: 20, now }).then((s) => s.waiting), []), []),
    read('what goes together', loadJoined(now), []),
    // All of them, not only the open ones: what has been built or turned down
    // is how an idea with other words for it is known not to be new.
    read('the ideas', later(() => listBacklog(undefined, { strict: true }), [] as BacklogItemData[]), []),
    read('your email', mailAsks(now), []),
    read('your documents', papers(), { actions: [], dates: [] }),
    read<NeedsState>('your to-dos', loadNeedsState(), { todos: [], later: {} }),
    Promise.all(SITE_NEEDS.map(([what, load]) => read(what, load(), []))).then((r) => r.flat()),
    read('your ambitions', asksWaiting(), []),
  ]);
  const { flows, fixes } = withFixes(flowItems(day), doctor, links.length > 0);
  const { ideas, more } = bestIdeas(backlog, MAX_ATTEMPTS, wanted);
  const today = londonDay(now), asks = notPutOff(mail, state.later, now);
  // A join he has put off, or answered, does not stand for the email in it.
  const standing = joined.filter((j) => !(state.later[`joined:${j.id}`] > today));
  const inJoin = new Set(standing.flatMap((j) => mailIn(j, asks).map((m) => m.id)));
  const all = [
    ...plans.map((p) => proposalItem(p.plan, { runsOut: p.runsOut, now })),
    ...gates.map((g) => gateItem(g, now)).filter((i): i is WaitingItem => !!i),
    ...links.map(connectionItem),
    ...asking.map(askingItem),
    ...flows,
    ...ready.map((i) => readyItem(i, DESK)).filter((i): i is WaitingItem => !!i),
    ...fixes,
    ...joined.map((j) => joinedItem(j, asks)),
    // A join has its own row, with its own answers.
    ...notes.filter((n) => !joined.some((j) => j.id === n.id)).map(noteItem),
    ...ideas.map(ideaItem),
    ...site.map(siteItem),
    ...state.todos.filter((t) => !t.doneAt).map((t) => todoItem(t, now)),
    ...mail.filter((m) => !inJoin.has(m.id)).map((m) => emailItem(m, now)),
    ...paper.actions.map((d) => documentItem(d, now)),
    ...ambitions.map(ambitionItem),
  ].map(asItStands);
  const { on, off } = splitPutOff(all, state.later, now);
  return { list: { ...assemble(on, { moreIdeas: more, missing }), ...(off.length ? { putOff: off } : {}) }, asked: new Set(mail.map((m) => m.id)), dates: paper.dates };
}

// ── Answers ────────────────────────────────────────────────────────────────

export interface WaitingAnswerInput {
  id: string;
  op: string;
  text: string;
  version: string | null;
}

/**
 * `item`: what is there now, where the answer moved it on rather than finished
 * it (an idea now has its plan). Null: it is dealt with.
 */
export type WaitingReply =
  | { status: 200; body: { ok: true; message: string; item: WaitingItem | null } }
  | { status: 400 | 404 | 409 | 502; body: { error: string; item?: WaitingItem | null } };

const done = (message: string, item: WaitingItem | null = null): WaitingReply => ({ status: 200, body: { ok: true, message, item } });
const no = (status: 400 | 404 | 409 | 502, error: string, item?: WaitingItem | null): WaitingReply => ({ status, body: { error, ...(item === undefined ? {} : { item }) } });
const GONE = 'That is not waiting any more.';
const CHANGED = 'That has changed since you read it. Have another look.';

/**
 * What Face ID signs for an answer: which item, which button, which version he
 * was reading, and a fingerprint of anything he typed. The app builds the same
 * (`WaitingAnswer.subject`), and both sides' tests hold the same example.
 */
export function waitingSubject(a: Pick<WaitingAnswerInput, 'id' | 'op' | 'version' | 'text'>): string {
  return [a.id, a.op, a.version ?? '-', a.text ? createHash('sha256').update(a.text, 'utf8').digest('hex') : '-'].join('/');
}

/** Carry out an answer a model has to write something for: once, and to the
 *  end, whether or not the phone is still there. */
async function writing(item: WaitingItem, work: () => Promise<WaitingReply>): Promise<WaitingReply> {
  let going = underWay.get(item.id);
  if (!going) {
    going = work().finally(() => underWay.delete(item.id));
    underWay.set(item.id, going);
    going.catch((err) => console.error(`[waiting] ${item.id} failed:`, said(err)));
  }
  let timer: ReturnType<typeof setTimeout>;
  const late = new Promise<null>((resolve) => { timer = setTimeout(() => resolve(null), HOLD_MS); });
  const reply = await Promise.race([going, late]).finally(() => clearTimeout(timer));
  return reply ?? done('jkai is still writing. It will be here when it’s done.', asItStands(item));
}

export async function answerWaiting(a: WaitingAnswerInput, now = new Date()): Promise<WaitingReply> {
  const at = a.id.indexOf(':');
  const kind = at > 0 ? a.id.slice(0, at) : '';
  const key = a.id.slice(at + 1);
  if (!key) return no(404, GONE);
  if (a.op === 'snooze' || a.op === 'unsnooze') return answerPutOff(kind, a, now);
  switch (kind) {
    case 'mail': return answerMail(key, a, now);
    case 'doc': return answerPaper(key, a, now);
    case 'todo': return answerTodo(key, a, now);
    case 'flow': return answerFlow(key, a);
    case 'fix': return answerFix(key, a);
    case 'idea': return answerIdea(key, a);
    case 'build': return answerReady(key, a, now);
    case 'joined': return answerJoined(key, a, now);
    case 'amb': return answerAmbition(key, a);
    case 'prop': return answerProposal(key, a, now);
    default: return no(404, GONE);
  }
}

/** `<ambition>:<ask>`, answered in his words. Only that ends or wakes an ambition. */
async function answerAmbition(key: string, a: WaitingAnswerInput): Promise<WaitingReply> {
  const at = key.lastIndexOf(':');
  if (at < 1) return no(404, GONE);
  if (a.op !== 'answer') return no(400, 'That is not one of its answers.');
  try {
    const after = await answerAsk(key.slice(0, at), key.slice(at + 1), a.text);
    await import('$lib/brain/look.server').then((m) => m.lookAtSaid(after, true));
  } catch (err) {
    if (err instanceof AmbitionError) return no(err.status, err.message);
    throw err;
  }
  return done('Noted. It will look again with that.');
}

// ── jkai's plans ───────────────────────────────────────────────────────────

const ON_HOLD = 'Noted. Everything is on hold, so it starts when you press Carry on.';

/** The same functions the plan routes call, so a yes means the same from either. */
async function answerProposal(id: string, a: WaitingAnswerInput, now: Date): Promise<WaitingReply> {
  const press = { by: 'session' as const };
  try {
    const plan = await loadPlan(id);
    if (!plan) return no(404, GONE, null);
    if (a.op === 'seen') {
      await seePlan(id);
      return done('Put away.');
    }
    if (a.op === 'stop') {
      await stopPlan(id);
      return done('Stopped. Nothing more will be done.');
    }
    if (a.op === 'answer') {
      if (plan.asks?.kind !== 'words') return no(409, CHANGED, proposalItem(plan, { now }));
      await answerStep(id, plan.asks.step, a.text, a.version ?? undefined);
      return done((await isHeld()) ? ON_HOLD : 'Noted. It carries on.');
    }
    if (a.op !== 'do' && a.op !== 'sign' && a.op !== 'notnow') return no(400, 'That is not one of its answers.');
    if (a.version !== plan.version) return no(409, CHANGED, proposalItem(plan, { now }));
    if (a.op === 'notnow') {
      await declinePlan(id, a.version);
      return done('Left. It will not be done.');
    }
    // What is signed for is answered with `sign`, the answer the phone puts Face ID over.
    if (plan.faceId && a.op !== 'sign') return no(400, 'That one is signed for. Have another look.', proposalItem(plan, { now }));
    if (plan.asks?.kind === 'yes') await approveStep(id, a.version, plan.asks.step, press);
    else await approvePlan(id, a.version, press);
    return done((await isHeld()) ? ON_HOLD : 'Under way.');
  } catch (err) {
    if (err instanceof PlanError) return no(err.status, err.message);
    throw err;
  }
}

// ── Email, papers and his own to-dos ───────────────────────────────────────

const NOT_ONE = 'That is not one of its answers.';
/** Ticked off, with the way back while he is still looking at it. */
const ticked = (item: WaitingItem): WaitingItem => ({ ...item, part: 'later', detail: 'Done', answers: [{ op: 'undo', label: 'Undo' }] });

async function answerMail(id: string, a: WaitingAnswerInput, now: Date): Promise<WaitingReply> {
  if (a.op !== 'done' && a.op !== 'undo') return no(400, NOT_ONE);
  const was = a.op === 'done' ? (await mailAsks(now)).find((m) => m.id === id) : undefined;
  if (!(await markMailDone(id, a.op === 'done'))) return no(404, GONE, null);
  if (a.op === 'done') return done('Ticked off. It asks again only if a new message comes.', was ? ticked(emailItem(was, now)) : null);
  const back = (await mailAsks(now)).find((m) => m.id === id);
  return done('Back on the list.', back ? emailItem(back, now) : null);
}

async function answerPaper(fileId: string, a: WaitingAnswerInput, now: Date): Promise<WaitingReply> {
  if (a.op !== 'done' && a.op !== 'undo') return no(400, NOT_ONE);
  const was = a.op === 'done' ? (await papers()).actions.find((d) => d.fileId === fileId) : undefined;
  const res = await requestExtracted('drive', 'PATCH', `/api/files/${encodeURIComponent(fileId)}/analyse`, {
    headers: { 'content-type': 'application/json' }, body: Buffer.from(JSON.stringify({ done: a.op === 'done' })),
  });
  if (res.status === 404) return no(404, GONE, null);
  if (res.status >= 400) return no(502, 'Drive did not take that.');
  if (a.op === 'done') return done('Ticked off.', was ? ticked(documentItem(was, now)) : null);
  const back = (await papers()).actions.find((d) => d.fileId === fileId);
  return done('Back on the list.', back ? documentItem(back, now) : null);
}

async function answerTodo(id: string, a: WaitingAnswerInput, now: Date): Promise<WaitingReply> {
  if (a.op !== 'done' && a.op !== 'undo' && a.op !== 'delete') return no(400, NOT_ONE);
  const found = await changeNeedsState(now, (s) => {
    const t = s.todos.find((x) => x.id === id);
    if (!t) return { state: s, out: null };
    const next = { ...t, doneAt: a.op === 'done' ? now.toISOString() : null };
    return { state: { ...s, todos: a.op === 'delete' ? s.todos.filter((x) => x.id !== id) : s.todos.map((x) => (x.id === id ? next : x)) }, out: next };
  });
  if (!found) return no(404, GONE, null);
  if (a.op === 'delete') return done('Deleted.');
  return a.op === 'done' ? done('Done.', ticked(todoItem(found, now))) : done('Back on the list.', todoItem(found, now));
}

/** Something of his own on the list. The same words twice are one to-do. */
export async function addToList(input: { text: string; due: string | null }, now = new Date()): Promise<WaitingReply> {
  if (!input.text.trim()) return no(400, 'Say what it is.');
  try {
    const { todo, isNew } = await changeNeedsState(now, (s) => {
      const { state, ...out } = addTodo(s, { id: randomUUID(), ...input }, now);
      return { state, out };
    });
    return done(isNew ? 'On the list.' : 'It was on the list already.', todoItem(todo, now));
  } catch (err) {
    return no(409, said(err));
  }
}

/** `text`: the day to bring it back, when he named one. */
async function answerPutOff(kind: string, a: WaitingAnswerInput, now: Date): Promise<WaitingReply> {
  // jkai has stopped for its answer: putting that off would leave it hanging.
  if (kind === 'gate') return no(400, 'jkai is holding for that one.');
  if (a.op === 'unsnooze') {
    await changeNeedsState(now, (s) => ({ state: { ...s, later: Object.fromEntries(Object.entries(s.later).filter(([id]) => id !== a.id)) }, out: null }));
    return done('Back on the list.');
  }
  if (a.text && !(isDay(a.text) && a.text > londonDay(now))) return no(400, 'Give a day from tomorrow on, as YYYY-MM-DD.');
  // Only something that is on the list, or the row fills with nothing.
  const item = (await loadWaiting({ now, ideas: IDEAS_MAX })).items.find((i) => i.id === a.id);
  if (!item) return no(409, GONE, null);
  const until = a.text || backOn(item.due ?? null, now);
  await changeNeedsState(now, (s) => ({ state: { ...s, later: { ...s.later, [a.id]: until } }, out: null }));
  return done('Put off.', splitPutOff([item], { [a.id]: until }, now).off[0] ?? null);
}

async function answerFlow(workflowId: string, a: WaitingAnswerInput): Promise<WaitingReply> {
  if (a.op !== 'run') return no(400, 'That is not one of its answers.');
  // Only one that is on the list: this is an answer to it, not a way to run anything.
  if (!flowItems(await loadWorkflowDay()).some((i) => i.id === a.id)) return no(409, GONE, null);
  const { startRun } = await import('$lib/workflows-client/start-run');
  const started = await startRun({ workflowId, trigger: 'manual', label: 'phone' });
  return started ? done('Running it again now.') : no(404, 'That workflow is not there any more.');
}

async function answerFix(workflowId: string, a: WaitingAnswerInput): Promise<WaitingReply> {
  if (a.op !== 'fix' && a.op !== 'leave') return no(400, 'That is not one of its answers.');
  const notes = (await doctorOverview()).stories.filter((n) => n.workflowId === workflowId && n.status === 'proposed');
  if (!notes.length) return no(409, GONE, null);
  // "Accepted" means he has it in hand: the doctor stops proposing it, and
  // closes it by itself once the failure stops. Changing the workflow is what
  // the chat this opens is for.
  for (const n of notes) {
    const { status, body } = await actOnDoctorFinding(n.id, a.op === 'fix' ? 'accept' : 'dismiss');
    if (status >= 400) return no(502, typeof body.error === 'string' ? body.error : 'The workflow doctor did not take that.');
  }
  return done(a.op === 'fix' ? 'Over to jkai.' : 'Left alone. The doctor will not bring it up again.');
}

async function answerIdea(slug: string, a: WaitingAnswerInput): Promise<WaitingReply> {
  const item = await getBacklogItem(slug);
  if (!item) return no(404, GONE, null);
  if (a.op === 'undo') return done('Back on the list.', ideaItem(await setParked(slug, false)));
  if (item.status !== 'open' || item.buildRef || item.commissionId) return no(409, GONE, null);

  switch (a.op) {
    case 'brief': {
      if (item.grooming) return done('Here is the plan.', ideaItem(item));
      return writing(ideaItem(item), async () => {
        const { backlogPorts } = await import('$lib/site-review/backlog-ports.server');
        const grooming = await backlogPorts().groom({ slug, title: item.title, detail: item.detail ?? '', kind: item.kind, priority: item.priority });
        return done('Here is the plan.', ideaItem(await saveBriefDraft(slug, grooming as unknown as NonNullable<BacklogItemData['grooming']>)));
      });
    }
    case 'accept': {
      if (!item.grooming) return no(409, 'Its plan is not written yet.', ideaItem(item));
      if (item.grooming.acceptedAt) return done('It is already in the queue.');
      if (a.version !== ideaVersion(item)) return no(409, CHANGED, ideaItem(item));
      await updateBacklogItem(slug, { title: item.title, detail: item.detail, kind: item.kind, priority: item.priority, grooming: item.grooming });
      const ahead = (await listBacklog('open')).filter((i) => i.slug !== slug && i.grooming?.acceptedAt && !i.buildRef && !i.commissionId && i.attempts < MAX_ATTEMPTS).length;
      return done(`In line for Claude Code, ${lineBehind(ahead)}. You will see it here when it is ready to test.`);
    }
    case 'later':
      // And the others about the same thing, or the next one up is this again.
      for (const i of [item, ...likeIt(item, await listBacklog('open'), MAX_ATTEMPTS)]) await setPriority(i.slug, i.priority + 1);
      return done('Moved down the list.');
    case 'no':
      await setParked(slug, true, TURNED_DOWN);
      return done('Gone. jkai will not suggest it again.', {
        id: a.id, kind: 'idea', part: 'later', title: item.title, detail: 'You said no', at: null, rows: [], answers: [{ op: 'undo', label: 'Undo' }],
      });
    default:
      return no(400, 'That is not one of its answers.');
  }
}

/** By the same press as the note's own card. What he says about one moves the bar for what is at stake in it (`joined/worth.ts`). */
async function answerJoined(id: string, a: WaitingAnswerInput, now: Date): Promise<WaitingReply> {
  const [note] = await loadJoined(now, { id });
  if (!note) return no(404, GONE, null);
  switch (a.op) {
    case 'done': {
      const mail = mailIn(note, await mailAsks(now));
      if (!mail.length) return no(409, 'The email in this is not waiting any more.', joinedItem(note));
      for (const m of mail) await markMailDone(m.id, true);
      await import('$lib/daydream/thought-store').then((m) => m.recordFeedback(id, 'useful', undefined, 'action'));
      return done('Ticked off, and the email with it.', ticked(joinedItem(note, mail)));
    }
    case 'do':
    case 'undo': {
      if (a.op === 'undo' && !note.press?.done) {
        for (const p of note.parts) if (p.stream === 'email') await markMailDone(p.ref.slice('email:'.length), false);
        await reopenJoined(id);
        return done('Back on the list.', joinedItem(note, await mailAsks(now)));
      }
      if (!note.press) return no(409, 'There is nothing here for a button to do.', joinedItem(note));
      const back = a.op === 'undo';
      const out = note.press.by === 'do'
        ? await import('$lib/daydream/act/act.server').then((m) => (back ? m.undoIt(id) : m.doIt(id)))
        : await import('$lib/daydream/act/solution.server').then(async (m) => (back ? m.undoSolution(id) : m.runSolution(id, (await import('$lib/site-review/backlog-ports.server')).backlogPorts)));
      if (!out.ok) return no(409, out.reason, joinedItem(note));
      if (back) await reopenJoined(id);
      const [after] = await loadJoined(now, { id });
      const words = 'message' in out ? out.message : out.label;
      return done(back ? 'Taken back.' : words || 'Done.', after ? { ...joinedItem(after), ...(back ? {} : { detail: words || 'Done' }) } : null);
    }
    case 'good':
      await import('$lib/daydream/thought-store').then((m) => m.recordFeedback(id, 'useful', undefined, 'explicit'));
      return done('Noted. More like this.');
    case 'no':
      await import('$lib/daydream/thought-store').then((m) => m.recordFeedback(id, 'not_useful', undefined, 'explicit'));
      return done('Gone. Just this one: others like it can still come.');
    default:
      return no(400, NOT_ONE);
  }
}

/** The only answer from here is a no with its reason. The yes is the merge, on the site. */
async function answerReady(slug: string, a: WaitingAnswerInput, now: Date): Promise<WaitingReply> {
  const found = await queueItem(slug);
  const item = found && readyItem(found, DESK);
  if (!item) return no(found ? 409 : 404, GONE, null);
  if (a.op !== 'back') return no(400, 'That is not one of its answers.', item);
  if (a.version !== item.version) return no(409, CHANGED, item);
  const res = await answerItem(slug, { good: false, why: a.text }, now);
  return res.ok ? done('Sent back to the queue with your note.') : no(400, res.reason, item);
}
