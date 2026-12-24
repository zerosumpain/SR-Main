// src/lib/site-review/review.server.ts
//
// The daily site review: whose turn it is, the review itself, and what is kept.
// At most ONE idea a day reaches him, the best the critic let through, as an
// ordinary daydream note whose press is "Build it". It never rings: ideas wait
// on the front page (his answer of 23 December 2026).

import { and, desc, eq, gte, isNull, like, lt, sql } from 'drizzle-orm';
import { db } from '$lib/db';
import { daydreamThoughts } from '$lib/db/schema';
import { getLLMClient } from '$lib/llm/client';
import { resolveDaydreamModel } from '$lib/daydream/model';
import { reasonOf, REASON_LABEL } from '$lib/daydream/reasons';
import { SITE_IDEA_REASON } from '$lib/daydream/act/loops';
import { readSolve, storeSolve } from '$lib/daydream/act/solution';
import { QUESTION_EVIDENCE_KIND, slugOf } from '$lib/daydream/think/audit';
import { persistCandidates } from '$lib/daydream/thought-store';
import { getSetting, setSetting } from '$lib/server/models/settings';
import { resolveChatTurnModel } from '$lib/server/models/workload-settings';
import { codeReader } from './code.server';
import { ideaBrief, ideaNarrative, type SiteIdea } from './ideas';
import { checkDue, WORKED, type Worked } from '$lib/selfimprove/handoff';
import { loadQueue } from './queue.server';
import { reviewUnit, surfaceFacts, type Reviewed } from './review';
import { nextUnit, type Unit } from './signals';
import { loadSiteState, type SiteState } from './signals.server';
import { surfaceById, surfaceForPath } from './surfaces.server';

const STATE_KEY = 'site_review.state';
const KEEP_RUNS = 45;
const REMEMBER_DAYS = 120;
const DAY = 86_400_000;
/** The label a site idea carries where a life note has its channel. */
export const SITE_CHANNEL = 'site';

export interface ReviewRun {
  at: string;
  unitId: string;
  title: string;
  ideas: Array<{ title: string; shown: boolean; worth: number; why: string; noteId: string | null }>;
  dropped: number;
  nothing: string | null;
  error: string | null;
  tokens: number;
}

export interface ReviewState {
  last: Record<string, string>;
  runs: ReviewRun[];
}

export async function loadReviewState(): Promise<ReviewState> {
  const v = await getSetting<Partial<ReviewState>>(STATE_KEY);
  return { last: v?.last ?? {}, runs: Array.isArray(v?.runs) ? v.runs : [] };
}

/** One review a day, by London's calendar. */
export function reviewedToday(state: ReviewState, now: Date): boolean {
  const day = (d: Date): string => d.toLocaleDateString('en-CA', { timeZone: 'Europe/London' });
  return state.runs.some((r) => day(new Date(r.at)) === day(now));
}

/** Days an idea waits for an answer. Silence is a weak no: it leaves the front page and the reviewer is told. */
export const WAIT_DAYS = 14;

export async function letGo(now: Date): Promise<number> {
  const gone = await db
    .update(daydreamThoughts)
    .set({ status: 'expired', suppressedReason: `no answer in ${WAIT_DAYS} days`, updatedAt: now })
    .where(and(eq(daydreamThoughts.suppressedReason, SITE_IDEA_REASON), isNull(daydreamThoughts.feedback), lt(daydreamThoughts.createdAt, new Date(now.getTime() - WAIT_DAYS * DAY))))
    .returning({ id: daydreamThoughts.id });
  return gone.length;
}

/** Everything already said, with what he made of it: the reviewer must neither repeat it nor miss the lesson. */
async function alreadySaid(state: ReviewState, now: Date): Promise<string[]> {
  const rows = await db
    .select({ title: daydreamThoughts.title, feedback: daydreamThoughts.feedback, note: daydreamThoughts.feedbackNote, status: daydreamThoughts.status })
    .from(daydreamThoughts)
    .where(and(eq(daydreamThoughts.kind, 'think_build'), gte(daydreamThoughts.createdAt, new Date(now.getTime() - REMEMBER_DAYS * DAY))))
    .orderBy(desc(daydreamThoughts.createdAt))
    .limit(60);
  const said = rows.map((r) => {
    const reason = reasonOf(r.note);
    const answer = r.feedback === 'useful' ? 'he said yes' : r.feedback ? `he said no${reason ? `: ${REASON_LABEL[reason].toLowerCase()}` : r.note ? `: ${r.note.slice(0, 160)}` : ''}` : reason === 'not_now' ? 'not now' : r.status === 'expired' ? 'he left it unanswered for a fortnight' : 'no answer yet';
    return `${r.title} (${answer})`;
  });
  const queued = (await loadQueue({ live: true })).map((q) => `${q.title} (${q.handoff.state === 'live' ? 'built' : 'accepted, not built yet'})`);
  const killed = state.runs.flatMap((r) => r.ideas.filter((i) => !i.shown).map((i) => `${i.title} (rejected in review: ${i.why.slice(0, 120)})`)).slice(0, 25);
  return [...new Set([...queued, ...said, ...killed])];
}

/** Put the day's idea in front of him. Returns the note's id. */
async function show(idea: SiteIdea, facts: ReadonlyMap<string, string>, unit: Unit, runId: string, now: Date): Promise<string | null> {
  const surface = surfaceForPath(idea.page) ?? surfaceById(unit.surfaceIds[0]);
  const site = { repo: idea.repo, page: idea.page, surfaceId: surface?.id ?? null, size: idea.size, brief: ideaBrief(idea, facts), smallest: idea.smallest, measure: idea.measure };
  const dedupeKey = `site:${slugOf(idea.title)}`;
  await persistCandidates(
    [
      {
        kind: 'think_build',
        title: idea.title,
        explanation: `From the review of ${unit.title}. ${idea.facts.map((f) => facts.get(f)).filter(Boolean).join(' ')}`.slice(0, 900),
        rawScore: 1,
        components: { audited: 1 },
        evidence: [
          ...idea.facts.map((f) => ({ kind: 'site-fact', id: `${unit.id}#${f}`, note: (facts.get(f) ?? f).slice(0, 300) })),
          { kind: QUESTION_EVIDENCE_KIND, id: SITE_CHANNEL, note: `site review × ${unit.title}` },
        ],
        dedupeKey,
        proposedActions: [storeSolve({ kind: 'build', title: idea.title, what: idea.change.slice(0, 600), site })] as never,
      },
    ],
    { runId, now },
  );
  const [row] = await db
    .update(daydreamThoughts)
    // Kept off every push path by the same words a note with no step gets.
    .set({ narrative: ideaNarrative(idea), status: 'suppressed', channel: 'silent', suppressedReason: SITE_IDEA_REASON, updatedAt: now })
    .where(and(eq(daydreamThoughts.dedupeKey, dedupeKey), sql`${daydreamThoughts.feedback} is null`))
    .returning({ id: daydreamThoughts.id });
  return row?.id ?? null;
}

export interface SiteReviewResult {
  skipped?: string;
  unit?: string;
  run?: ReviewRun;
  tokens: number;
  toolCalls: number;
}

export async function runSiteReview(opts: { now?: Date; force?: string } = {}): Promise<SiteReviewResult> {
  const now = opts.now ?? new Date();
  const [state, site] = await Promise.all([loadReviewState(), loadSiteState(now)]);
  const unit = opts.force ? (site.units.find((u) => u.id === opts.force) ?? null) : nextUnit(site.units, state.last, now);
  if (!unit) return { skipped: 'every surface has been reviewed this month', tokens: 0, toolCalls: 0 };
  // With no visits, requests or releases to go on it would be guessing.
  if (site.missing.length >= 3) return { skipped: `not enough to go on: ${site.missing.join(', ')} could not be read`, tokens: 0, toolCalls: 0 };

  const [writer, critic] = await Promise.all([resolveDaydreamModel(), resolveChatTurnModel()]);
  const [w, c] = await Promise.all([getLLMClient(writer), getLLMClient(critic)]);
  const done: Reviewed = await reviewUnit(
    { today: now.toISOString().slice(0, 10), unit, surfaces: site.surfaces, states: site.states, before: await alreadySaid(state, now), code: codeReader(new Set(site.surfaces.map((s) => s.repo))) },
    w,
    c,
  );

  const runId = `site-review:${now.toISOString()}`;
  const best = done.ideas.find((i) => i.verdict.keep);
  const noteId = best ? await show(best.idea, done.facts, unit, runId, now) : null;
  const run: ReviewRun = {
    at: now.toISOString(),
    unitId: unit.id,
    title: unit.title,
    ideas: done.ideas.map((i) => ({ title: i.idea.title, shown: i === best && !!noteId, worth: i.verdict.worth, why: i.verdict.why, noteId: i === best ? noteId : null })),
    dropped: done.dropped.length,
    nothing: done.nothing,
    error: done.error,
    tokens: done.tokens,
  };
  if (done.dropped.length) console.warn('[site-review] dropped:', done.dropped.join(' | '));
  // Re-read before writing. A failed review does not use up the surface's turn.
  const cur = await loadReviewState();
  await setSetting(STATE_KEY, { last: done.error ? cur.last : { ...cur.last, [unit.id]: now.toISOString() }, runs: [run, ...cur.runs].slice(0, KEEP_RUNS) } satisfies ReviewState);
  return { unit: unit.title, run, tokens: done.tokens, toolCalls: done.toolCalls };
}

// ── Did it work? ───────────────────────────────────────────────────────────

/** Judge what has been live for thirty days against the number it promised. At most one a day. */
export async function checkOneShipped(now: Date, site?: SiteState): Promise<string | null> {
  const due = (await loadQueue({ live: true })).find((i) => checkDue(i.handoff, now));
  if (!due) return null;
  const { setHandoff } = await import('$lib/selfimprove/backlog');
  const m = due.handoff.measure!;
  const state = site ?? (await loadSiteState(now));
  const surface = due.handoff.surfaceId ? surfaceById(due.handoff.surfaceId) : undefined;
  const facts = surface ? surfaceFacts(surface, state.states.get(surface.id)!) : [];
  const { client, model } = await getLLMClient(await resolveChatTurnModel());
  const res = await client.chat.completions.create({
    model,
    temperature: 0,
    max_tokens: 800,
    messages: [
      {
        role: 'system',
        content: `Thirty days ago a change to John’s site went live. Say whether it did what it promised, from the facts only. It promised: ${m.what}, from ${m.now} to ${m.target}. Answer with JSON: {"result":"worked"|"partly"|"no"|"cannot_tell","now":"the figure today, or not recorded","why":"one plain sentence"}. If the facts do not hold the figure, the answer is cannot_tell: never estimate it.`,
      },
      { role: 'user', content: `The change: ${due.title}\n\n${due.detail.slice(0, 1500)}\n\nThe last thirty days, counted by code:\n${facts.join('\n') || 'Nothing is recorded about this surface.'}` },
    ],
  });
  const { parseReply } = await import('$lib/daydream/think/audit');
  const o = (parseReply(res.choices[0]?.message?.content ?? '') ?? {}) as { result?: string; now?: unknown; why?: unknown };
  const result: Worked = (WORKED as readonly string[]).includes(o.result ?? '') ? (o.result as Worked) : 'cannot_tell';
  await setHandoff(due.slug, { ...due.handoff, worked: { at: now.toISOString(), result, now: String(o.now ?? 'not recorded').slice(0, 80), why: String(o.why ?? 'The check gave no reason.').slice(0, 300) } });
  return `${due.title}: ${result}`;
}

/** The review's ideas he has not answered, newest first. */
export async function openSiteIdeas(): Promise<Array<{ id: string; title: string; detail: string; at: string; repo: string; measure: { what: string; now: string; target: string } | null; change: string; smallest: string }>> {
  const rows = await db
    .select({ id: daydreamThoughts.id, title: daydreamThoughts.title, narrative: daydreamThoughts.narrative, explanation: daydreamThoughts.explanation, actions: daydreamThoughts.proposedActions, at: daydreamThoughts.createdAt })
    .from(daydreamThoughts)
    .where(and(eq(daydreamThoughts.suppressedReason, SITE_IDEA_REASON), isNull(daydreamThoughts.feedback), eq(daydreamThoughts.status, 'suppressed')))
    .orderBy(desc(daydreamThoughts.createdAt))
    .limit(WAIT_DAYS);
  return rows.flatMap((r) => {
    const solve = readSolve(r.actions);
    if (solve?.plan.kind !== 'build' || !solve.plan.site || solve.stored.done) return [];
    const { repo, measure, smallest } = solve.plan.site;
    return [{ id: r.id, title: r.title, detail: (r.narrative ?? r.explanation).split('\n\n')[0], at: r.at.toISOString(), repo, measure, change: solve.plan.what, smallest }];
  });
}

/** His answers to site ideas, for the goals on the page. */
export async function ideaAnswers(now: Date): Promise<{ shown: number; yes: number; no: number; later: number; by: Record<string, 'yes' | 'no' | 'later' | null> }> {
  const rows = await db
    .select({ id: daydreamThoughts.id, feedback: daydreamThoughts.feedback, note: daydreamThoughts.feedbackNote })
    .from(daydreamThoughts)
    .where(and(like(daydreamThoughts.dedupeKey, 'site:%'), gte(daydreamThoughts.createdAt, new Date(now.getTime() - 30 * DAY))));
  const by = Object.fromEntries(rows.map((r) => [r.id, r.feedback === 'useful' ? ('yes' as const) : r.feedback ? ('no' as const) : reasonOf(r.note) === 'not_now' ? ('later' as const) : null]));
  const count = (a: 'yes' | 'no' | 'later'): number => Object.values(by).filter((v) => v === a).length;
  return { shown: rows.length, yes: count('yes'), no: count('no'), later: count('later'), by };
}
