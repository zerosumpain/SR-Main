// src/lib/today/waiting.server.ts
//
// The reads and the answers behind "Waiting on you" (`waiting.ts` decides what
// each item says). OWNER ONLY: what jkai is asking, workflow errors and build
// briefs are all in here. Its callers are the two routes under
// `/api/native/waiting`, behind `withDevice`.
//
// Every answer goes through the path the website's own button takes, so a yes
// from the phone and a yes from the desk leave the same record: the doctor's
// verdicts, the backlog's accepted brief, the development workspace's own
// dispatcher. A jkai turn is not answered here at all. The phone sends that to
// the chat, which is holding the turn.

import { createHash } from 'node:crypto';
import { isHttpError } from '@sveltejs/kit';
import { desc, eq, sql } from 'drizzle-orm';
import { connectorAttention } from '$lib/connectors/watch-store';
import { loadDaydreamSummary } from '$lib/daydream/summary.server';
import { db } from '$lib/db';
import { jkaiBuildDeliveries, jkaiBuilds } from '$lib/db/schema';
import { acknowledgementKeys } from '$lib/jkai/development-brief';
import type { DeliveryState } from '$lib/jkai/development';
import { OWNER_PRINCIPAL } from '$lib/server/area-predicates';
import { MAX_ATTEMPTS, getBacklogItem, listBacklog, saveBriefDraft, setParked, setPriority, updateBacklogItem } from '$lib/selfimprove/backlog';
import type { BacklogItemData } from '$lib/selfimprove/types';
import { loadWorkflowDay } from '$lib/workflows-client/day.server';
import { actOnDoctorFinding, doctorOverview } from '$lib/workflows-client/doctor-client';
import {
  assemble, bestIdeas, briefBlocked, buildItem, connectionItem, flowItems, gateItem, ideaItem, ideaVersion, noteItem, withFixes,
  type BuildRow, type GateRow, type WaitingItem, type WaitingList,
} from './waiting';

/** The best few. He can ask for more. */
export const IDEAS_SENT = 3;
const IDEAS_MAX = 30;
/** One slow source must not hold up a list he opened to answer something. */
const GIVE_UP_MS = 6000;
const GATE_KINDS = ['confirm', 'plan', 'clarify', 'secret_request'];

const said = (err: unknown): string => (err instanceof Error ? err.message : String(err));

function inTime<T>(p: Promise<T>): Promise<T> {
  let timer: ReturnType<typeof setTimeout>;
  const late = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error(`no answer in ${GIVE_UP_MS / 1000} seconds`)), GIVE_UP_MS);
  });
  return Promise.race([p, late]).finally(() => clearTimeout(timer));
}

/** The owner's turns that are holding for an answer, and those that died holding. */
async function openGates(): Promise<GateRow[]> {
  const res = await db.execute(sql`SELECT g.job_id, g.gate_key, g.kind, g.conversation_id, g.payload, g.opened_at, t.status
    FROM jkai_gates g JOIN jkai_turns t USING (job_id)
    WHERE g.principal_id = ${OWNER_PRINCIPAL} AND g.answered_at IS NULL AND g.consumed_at IS NULL
      AND g.kind IN (${sql.join(GATE_KINDS.map((k) => sql`${k}`), sql`, `)})
      AND t.status IN ('gated', 'running', 'interrupted')
      AND g.opened_at > now() - interval '2 days'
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

const BUILD = {
  buildId: jkaiBuildDeliveries.buildId, state: jkaiBuildDeliveries.state, revision: jkaiBuildDeliveries.revision, updatedAt: jkaiBuildDeliveries.updatedAt,
  title: jkaiBuilds.title, prompt: jkaiBuilds.prompt, status: jkaiBuilds.status, outcome: jkaiBuilds.outcome,
};
type BuildRead = { title: string | null; prompt: string | null; state: unknown } & Omit<BuildRow, 'title' | 'state'>;
const buildRow = ({ prompt, ...r }: BuildRead): BuildRow => ({ ...r, state: r.state as DeliveryState, title: r.title?.trim() || (prompt ?? '').split('\n')[0] });

async function recentBuilds(): Promise<BuildRow[]> {
  const found = await db.select(BUILD).from(jkaiBuildDeliveries).innerJoin(jkaiBuilds, eq(jkaiBuilds.id, jkaiBuildDeliveries.buildId))
    .orderBy(desc(jkaiBuildDeliveries.updatedAt)).limit(100);
  return found.map(buildRow);
}

async function oneBuild(id: string): Promise<BuildRow | null> {
  const [found] = await db.select(BUILD).from(jkaiBuildDeliveries).innerJoin(jkaiBuilds, eq(jkaiBuilds.id, jkaiBuildDeliveries.buildId))
    .where(eq(jkaiBuildDeliveries.buildId, id)).limit(1);
  return found ? buildRow(found) : null;
}

export async function loadWaiting(opts: { ideas?: number; now?: Date } = {}): Promise<WaitingList> {
  const now = opts.now ?? new Date();
  const wanted = Math.min(IDEAS_MAX, Math.max(1, Math.round(opts.ideas ?? IDEAS_SENT)));
  const missing: string[] = [];
  const read = <T>(what: string, p: Promise<T>, otherwise: T): Promise<T> =>
    inTime(p).catch((err) => {
      console.error(`[waiting] ${what} not read:`, said(err));
      missing.push(what);
      return otherwise;
    });
  const [gates, links, day, doctor, builds, notes, backlog] = await Promise.all([
    read('what jkai is asking', openGates(), []),
    read('your connections', connectorAttention().then((r) => r.items), []),
    read('your workflows', loadWorkflowDay(now), null),
    read('the workflow doctor', doctorOverview().then((o) => o.stories), []),
    read('your builds', recentBuilds(), []),
    read('daydream', loadDaydreamSummary({ limit: 20, now }).then((s) => s.waiting), []),
    read('the ideas', listBacklog('open'), [] as BacklogItemData[]),
  ]);
  const { flows, fixes } = withFixes(flowItems(day), doctor, links.length > 0);
  const ideas = bestIdeas(backlog, MAX_ATTEMPTS);
  return assemble(
    [
      ...gates.map((g) => gateItem(g, now)).filter((i): i is WaitingItem => !!i),
      ...links.map(connectionItem),
      ...flows,
      ...builds.map((b) => buildItem(b, now)).filter((i): i is WaitingItem => !!i),
      ...fixes,
      ...notes.map(noteItem),
      ...ideas.slice(0, wanted).map(ideaItem),
    ],
    { moreIdeas: Math.max(0, ideas.length - wanted), missing },
  );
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
 * it (an idea now has its plan, a build has another question). Null: it is dealt with.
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

export async function answerWaiting(a: WaitingAnswerInput, now = new Date()): Promise<WaitingReply> {
  const at = a.id.indexOf(':');
  const kind = at > 0 ? a.id.slice(0, at) : '';
  const key = a.id.slice(at + 1);
  if (!key) return no(404, GONE);
  switch (kind) {
    case 'flow': return answerFlow(key, a);
    case 'fix': return answerFix(key, a);
    case 'idea': return answerIdea(key, a);
    case 'build': return answerBuild(key, a, now);
    default: return no(404, GONE);
  }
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
      const { backlogPorts } = await import('$lib/selfimprove/follow-ports.server');
      const grooming = await backlogPorts().groom({ slug, title: item.title, detail: item.detail ?? '', kind: item.kind, priority: item.priority });
      return done('Here is the plan.', ideaItem(await saveBriefDraft(slug, grooming as unknown as NonNullable<BacklogItemData['grooming']>)));
    }
    case 'accept': {
      if (!item.grooming) return no(409, 'Its plan is not written yet.', ideaItem(item));
      if (item.grooming.acceptedAt) return done('It is already in the queue.');
      if (a.version !== ideaVersion(item)) return no(409, CHANGED, ideaItem(item));
      const blocked = briefBlocked(item.grooming);
      if (blocked) return no(409, blocked, ideaItem(item));
      await updateBacklogItem(slug, { title: item.title, detail: item.detail, kind: item.kind, priority: item.priority, grooming: item.grooming });
      const ahead = (await listBacklog('open')).filter((i) => i.slug !== slug && i.grooming?.acceptedAt && !i.buildRef && !i.commissionId && i.attempts < MAX_ATTEMPTS).length;
      return done(ahead ? `Queued behind ${ahead} other${ahead === 1 ? '' : 's'}. One is built a night.` : 'Queued for tonight. It stops at a pull request.');
    }
    case 'later':
      await setPriority(slug, item.priority + 1);
      return done('Moved down the list.');
    case 'no':
      await setParked(slug, true, 'Turned down on the phone.');
      return done('Gone. jkai will not suggest it again.', {
        id: a.id, kind: 'idea', part: 'later', title: item.title, detail: 'You said no', at: null, rows: [], answers: [{ op: 'undo', label: 'Undo' }],
      });
    default:
      return no(400, 'That is not one of its answers.');
  }
}

/** One action on the development workspace, as its own page sends it. Null when it worked, or the reason it did not. */
async function develop(id: string, body: Record<string, unknown>): Promise<string | null> {
  const { runDevelopmentAction } = await import('$lib/jkai/development-actions.server');
  try {
    const res = await runDevelopmentAction(id, body);
    if (res.ok) return null;
    const out = (await res.json().catch(() => null)) as { error?: unknown } | null;
    return typeof out?.error === 'string' ? out.error : 'That did not work.';
  } catch (err) {
    if (isHttpError(err)) return err.body.message;
    throw err;
  }
}

/** The brief as its own page would send it back, word for word. */
function briefBody({ state, revision }: BuildRow): Record<string, unknown> {
  const { brief } = state;
  return {
    revision, briefRevision: brief.revision, area: state.area, outcome: brief.outcome, constraints: brief.constraints ?? '', scope: brief.scope ?? '',
    dependencies: brief.dependencies ?? '', assumptions: brief.assumptions ?? '', questions: brief.questions ?? '', validation: brief.validation ?? '',
    routes: (brief.routes ?? []).join('\n'), newRoutes: (brief.newRoutes ?? []).join('\n'), criteria: state.criteria.map((c) => c.text).join('\n'),
  };
}

async function answerBuild(id: string, a: WaitingAnswerInput, now: Date): Promise<WaitingReply> {
  const row = await oneBuild(id);
  const item = row && buildItem(row, now);
  if (!row || !item) return no(row ? 409 : 404, GONE, null);
  if (!item.answers.some((x) => x.op === a.op)) return no(400, 'That is not one of its answers.', item);
  if (a.version !== item.version) return no(409, CHANGED, item);

  const again = async () => {
    const next = await oneBuild(id);
    return { row: next, item: next && buildItem(next, now) };
  };
  const refuse = async (why: string) => no(409, why, (await again()).item);
  /** On its way: autopilot grooms, builds, previews and reviews, and stops where the build is set to stop. */
  const go = async (): Promise<string | null> => {
    const next = await oneBuild(id);
    return next ? develop(id, { action: 'autopilot', enabled: true, revision: next.revision }) : GONE;
  };

  switch (a.op) {
    case 'answer': {
      if (!a.text) return no(400, 'It needs your answer in words.', item);
      const question = row.state.decisions.find((d) => !d.answer);
      const failed = question
        ? await develop(id, { action: 'answer', decisionId: question.id, answer: a.text, revision: row.revision })
        : await develop(id, { action: 'groom', ...briefBody(row), message: a.text });
      if (failed) return refuse(failed);
      const next = await again();
      if (next.row?.state.decisions.some((d) => !d.answer)) return done('Thanks. It has another question.', next.item);
      const stuck = await go();
      return stuck ? refuse(stuck) : done(question ? 'Answered. It is carrying on.' : 'jkai has rewritten the brief and starts in about ten minutes.');
    }
    case 'build': {
      const lint = row.state.brief.lint;
      const failed = await develop(id, { action: 'brief', ...briefBody(row), override: { lane: true, lint: true, acknowledged: lint ? acknowledgementKeys(lint) : [] } });
      if (failed) return refuse(failed);
      const stuck = await go();
      return stuck ? refuse(stuck) : done('Building it. You will hear when there is something to look at.');
    }
    case 'carry': {
      const stuck = await go();
      return stuck ? refuse(stuck) : done('Carrying on.');
    }
    case 'release': {
      const failed = await develop(id, { action: 'release', revision: row.revision });
      return failed ? refuse(failed) : done('Opening its pull request.');
    }
    case 'drop': {
      // The worker first, in case it is still holding a session; it may well not
      // know a build this old, and then the note on the workspace is enough.
      await develop(id, { action: 'stop', revision: row.revision }).catch(() => null);
      const next = await again();
      if (next.row && next.item) await develop(id, { action: 'autopilot', enabled: false, revision: next.row.revision });
      const left = (await again()).item;
      return left ? no(409, 'It would not stop from here. Stop it on the website.', left) : done('Dropped. The work so far is kept.');
    }
    default:
      return no(400, 'That is not one of its answers.', item);
  }
}
