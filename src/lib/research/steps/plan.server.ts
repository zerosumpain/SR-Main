/**
 * Decide what to look for this round.
 *
 * This step writes searches, so it sees the question, what the run found in
 * public, and past research, and nothing that rests on a private file.
 */
import { and, desc, eq, gte, isNull, ne, notInArray, sql } from 'drizzle-orm';
import { db } from '$lib/db';
import { facts, researchLeads, researchSessions, researchSteps, researchUpdates, sources } from '$lib/db/schema';
import { openSeed } from '$lib/deepdive/private.server';
import { describeScope, scopeAdmits } from '$lib/deepdive/scope';
import { searchResearch } from '$lib/deepdive/research-search';
import type { StepHandler } from '../drain.server';
import { SOURCE_HINTS } from '../kinds';
import { askJson } from '../llm.server';
import { addSource, readDocument } from '../page-store.server';
import { enqueue, type NewStep } from '../queue.server';
import { adapterFor, type SourceAdapter } from '../sources/registry';
import { fenced, UNTRUSTED_RULE } from '../untrusted';
import type { StepReport } from '../types';
import { sourceFits } from './look-up.server';
import {
  done, isPrivate, lines, list, once, plural, privateFactIds, queueReads, readsSoFar, restOfRound, runOf, theQuestion, usesPrivate, withinAllowance, words, type Run,
} from './run.server';

const MAX_LINES = 6;
const SEARCHES_PER_LINE = 3;
/** Paid searches in one round. The run's own ceiling is lower still for a standing run. */
const PAID_PER_ROUND = 2;
const PAGES_PER_ROUND = 20;
const PAST_PAGES = 6;
const LINKS_READ_FIRST = 3;
const DAY = 24 * 60 * 60_000;
const FALLBACK_CRITERIA = ['Does the job', 'Cost', 'Risk', 'Effort'];

interface PlannedSearch { source: string; query: string }
interface PlannedLine { question: string; why: string; gap: string; asked: number; searches: PlannedSearch[] }

const keyOfSearch = (source: string, query: string) => `${source}|${query.toLowerCase().replace(/\s+/g, ' ').trim()}`;

/** The sources this run can use, in the recipe's order. */
async function usable(run: Run): Promise<SourceAdapter[]> {
  const out: SourceAdapter[] = [];
  for (const id of run.recipe.sources) {
    const a = adapterFor(id);
    if (a && sourceFits(id, run.scope) && (!a.available || (await a.available().catch(() => false)))) out.push(a);
  }
  return out;
}

/** The opening of the pages somebody gave this run, so the plan is about them and not only about the question. */
async function openLinks(run: Run, signal: AbortSignal): Promise<Array<{ title: string; text: string }>> {
  const given = await db
    .select({ id: sources.id, documentId: sources.documentId, url: sources.url })
    .from(sources)
    .where(and(eq(sources.sessionId, run.row.id), eq(sources.addedBy, 'added')))
    .orderBy(sources.number);
  await queueReads(run.row.id, run.row.round, given.map((g) => g.id));
  const open = await Promise.allSettled(
    given
      .filter((g) => g.documentId && !isPrivate(g.url))
      .slice(0, LINKS_READ_FIRST)
      .map((g) => readDocument(g.documentId!, { signal: AbortSignal.any([signal, AbortSignal.timeout(30_000)]) })),
  );
  signal.throwIfAborted();
  return open.flatMap((r) =>
    r.status === 'fulfilled' && r.value.document.text
      ? [{ title: r.value.document.title ?? r.value.document.url, text: r.value.document.text.slice(0, 2500) }]
      : [],
  );
}

/** What earlier runs of the same person already found, as things known and as pages to read again without searching. */
async function pastResearch(run: Run): Promise<{ known: string[]; pages: Array<{ url: string; title: string }> }> {
  try {
    const found = await searchResearch([run.row.topic, ...run.goals].join('\n').slice(0, 2000), {
      topK: 20,
      minSim: 0.5,
      factsOnly: true,
      // `self` even for the owner: his own runs and the household's, not everybody's.
      visibleTo: { level: 'self', own: run.row.principalId },
    });
    // A finding with no web address came from a private file.
    const open = found.filter((h) => h.sessionId !== run.row.id && h.sourceUrl);
    const hidden = new Set<string>();
    for (const id of new Set(open.map((h) => h.sessionId))) for (const f of await privateFactIds(id)) hidden.add(f);
    const public_ = open.filter((h) => !hidden.has(h.factId));
    const pages = new Map(public_.filter((h) => scopeAdmits(run.scope, h.sourceUrl!)).map((h) => [h.sourceUrl!, { url: h.sourceUrl!, title: h.sourceTitle ?? '' }]));
    return { known: public_.map((h) => h.passage.slice(0, 300)), pages: [...pages.values()].slice(0, PAST_PAGES) };
  } catch (err) {
    // No embedding service, no memory: worth doing without.
    console.warn('[research] past research not searched:', err instanceof Error ? err.message : err);
    return { known: [], pages: [] };
  }
}

/** The background a run was started with. Known, public fields only: a seed may carry anything. */
async function seedWords(run: Run): Promise<string> {
  const seed = await openSeed(run.row);
  const out: string[] = [];
  const add = (label: string, v: unknown, max = 600) => {
    const s = Array.isArray(v) ? lines(v, 8, 300).join('; ') : words(v, max);
    if (s) out.push(`${label}: ${s}`);
  };
  add('Follows on from', seed.parentTopic);
  add('Gap to fill', seed.gapDescription);
  add('Idea to test', seed.hypothesisText);
  add('Names', seed.entityNames);
  add('Searches suggested', seed.suggestedQueries);
  add('Already found', seed.factContents);
  add('Summary so far', seed.clusterSummary);
  add('What the earlier research found', seed.parentFindings, 2000);
  add('What was asked', seed.instruction);
  if (seed.kind === 'news') {
    add('Story', seed.title);
    add('Text of the story', seed.articleText, 4000);
  }
  return out.join('\n');
}

/** What the run has found in public, what is in dispute, and what is missing. */
async function soFar(run: Run): Promise<{ findings: string[]; disputes: string[]; gaps: string[] }> {
  const hidden = await privateFactIds(run.row.id);
  const rows = (await db
    .select({ id: facts.id, content: facts.content, standing: facts.standing })
    .from(facts)
    .where(and(eq(facts.sessionId, run.row.id), isNull(facts.dismissedAt)))
    .orderBy(desc(facts.round), desc(facts.confidence))
  ).filter((f) => !hidden.has(f.id));
  const say = (f: { content: string; standing: string | null }) => `${f.content} (${f.standing ?? 'one source'})`;
  // The report's own questions were written by a step that may have read private files.
  const report = run.row.report as StepReport | null;
  const gaps = report?.open_questions && !(await usesPrivate(run.row.id)) ? lines(report.open_questions, 8) : [];
  return {
    findings: rows.slice(0, 40).map(say),
    disputes: rows.filter((f) => f.standing === 'disputed' || f.standing === 'contradicted').slice(0, 8).map(say),
    gaps,
  };
}

function readPlan(raw: unknown, o: { byId: Map<string, SourceAdapter>; first: boolean; mayPay: boolean; seen: (source: string, query: string) => boolean }): PlannedLine[] {
  let paid = 0;
  const taken = new Set<string>();
  return list(raw)
    .map((l) => {
      const gap = words(l.gap, 300);
      const searches: PlannedSearch[] = [];
      for (const s of list(l.searches)) {
        const [source, query] = [words(s.source, 40), words(s.query, 300)];
        const adapter = o.byId.get(source);
        const key = keyOfSearch(source, query);
        if (!adapter || query.length < 2 || taken.has(key) || o.seen(source, query)) continue;
        if (source === 'wayback' && !/^https?:\/\//.test(query)) continue;
        // Money only for a gap that has a name, and not before the free sources have had their turn.
        if (adapter.paid && (!o.mayPay || (!o.first && !gap) || paid >= PAID_PER_ROUND)) continue;
        if (adapter.paid) paid += 1;
        taken.add(key);
        searches.push({ source, query });
        if (searches.length >= SEARCHES_PER_LINE) break;
      }
      return { question: words(l.question, 300), why: words(l.why, 300), gap, asked: Number(l.asked) || 0, searches };
    })
    .filter((l) => l.question && l.searches.length)
    .slice(0, MAX_LINES);
}

export const plan: StepHandler = withinAllowance(async ({ step, signal }) => {
  const run = await runOf(step);
  const sessionId = run.row.id;
  const round = step.round;
  run.row.round = round;

  const [earlier] = await db
    .select({ startedAt: researchSteps.startedAt })
    .from(researchSteps)
    .where(and(eq(researchSteps.sessionId, sessionId), eq(researchSteps.kind, 'plan'), eq(researchSteps.status, 'done'), ne(researchSteps.id, step.id)))
    .orderBy(desc(researchSteps.round))
    .limit(1);
  const first = !earlier;

  const opened = await openLinks(run, signal);
  const past = first ? await pastResearch(run) : { known: [], pages: [] };
  if (past.pages.length) {
    const ids: string[] = [];
    for (const p of past.pages) ids.push((await addSource({ sessionId, candidate: p, addedBy: 'past' })).sourceId);
    await queueReads(sessionId, round, ids);
  }

  // Pages found and never opened, first the ones found while doubting; then watched pages that have changed since.
  let again = 0;
  if (!first) {
    const unread = await db
      .select({ id: sources.id })
      .from(sources)
      .leftJoin(researchLeads, eq(researchLeads.id, sources.leadId))
      .where(and(eq(sources.sessionId, sessionId), eq(sources.readState, 'found')))
      .orderBy(sql`(${researchLeads.origin} = 'hypothesis') desc nulls last`, sources.number)
      .limit(12);
    again += await queueReads(sessionId, round, unread.map((s) => s.id));
    const changed = await db
      .select({ ids: researchUpdates.sourceIds })
      .from(researchUpdates)
      .where(and(eq(researchUpdates.sessionId, sessionId), eq(researchUpdates.kind, 'page-changed'), gte(researchUpdates.createdAt, earlier.startedAt ?? new Date(0))));
    again += await queueReads(sessionId, round, [...new Set(changed.flatMap((c) => (Array.isArray(c.ids) ? (c.ids as string[]) : [])))], { again: true });
  }

  const adapters = await usable(run);
  const free = adapters.filter((a) => !a.paid);
  const offered = first && free.length ? free : adapters;
  const byId = new Map(offered.map((a) => [a.id, a]));

  const searched = new Set(
    (await db
      .select({ payload: researchSteps.payload })
      .from(researchSteps)
      .where(and(eq(researchSteps.sessionId, sessionId), eq(researchSteps.kind, 'look'), notInArray(researchSteps.status, ['failed', 'skipped']))))
      .map(({ payload }) => {
        const p = payload as { source?: string; query?: string };
        return keyOfSearch(p.source ?? '', p.query ?? '');
      }),
  );
  const standing = run.row.mode === 'standing';
  const asked = await db
    .select()
    .from(researchLeads)
    .where(and(eq(researchLeads.sessionId, sessionId), eq(researchLeads.status, 'queued'), eq(researchLeads.origin, 'followup')))
    .limit(MAX_LINES);
  const now = first ? null : await soFar(run);
  const seed = first ? await seedWords(run) : '';
  const criteria = lines((run.row.plan as { criteria?: unknown } | null)?.criteria, 6, 120);

  const prompt = [
    theQuestion(run),
    `Where it may look: ${describeScope(run.scope)}.`,
    `How to approach this kind of research: ${run.recipe.planner}`,
    `Sources you can use:\n${offered.map((a) => `- ${a.id}: ${SOURCE_HINTS[a.id] ?? a.label}`).join('\n')}`,
    criteria.length ? `Criteria already set (do not change them): ${criteria.join('; ')}` : '',
    seed ? `Background it was started with:\n${fenced('background', seed)}` : '',
    ...opened.map((p) => `They gave this page to read. Its opening:\n${fenced(p.title, p.text)}`),
    past.known.length ? `Already known from earlier research. Do not search for these again:\n${fenced('earlier findings', past.known.join('\n'))}` : '',
    asked.length ? `Questions they have asked since. Give each its own line and put its number in "asked":\n${asked.map((a, i) => `${i + 1}. ${a.query}`).join('\n')}` : '',
    now
      ? [
          `Found so far:\n${fenced('findings', now.findings.join('\n') || 'Nothing could be read. Try other words and other sources.')}`,
          now.disputes.length ? `In dispute. Look for something that settles it:\n${fenced('disputes', now.disputes.join('\n'))}` : '',
          now.gaps.length ? `Still open:\n${fenced('gaps', now.gaps.join('\n'))}` : '',
          standing ? 'This run keeps watch. You may repeat a useful search: only things newer than the last round come back.' : `Already searched (do not repeat):\n${[...searched].slice(-40).join('\n') || 'nothing'}`,
        ].filter(Boolean).join('\n\n')
      : '',
    `Answer with JSON: {${run.recipe.setsCriteria && !criteria.length ? '"criteria": ["what a good choice must do", ...], ' : ''}"lines": [{"question": "what this line should settle", "why": "why it matters", "gap": "the named gap it fills, or empty", "asked": 0, "searches": [{"source": "an id from the list", "query": "worded for that source"}]}]}`,
    first
      ? `Give 3 to ${MAX_LINES} lines, each with one to ${SEARCHES_PER_LINE} searches on different sources.`
      : `Give up to ${MAX_LINES} lines, only where more looking could change or firm up the answer. An empty list is a good answer if nothing is worth asking.${byId.has('web') ? ' Use "web" only when "gap" names something the free sources did not have.' : ''}`,
  ].filter(Boolean).join('\n\n');

  const { looks, paid, lineCount } = await planOnce();
  const parts = [
    looks ? `Planned ${plural(lineCount, 'line')} of enquiry and ${plural(looks, 'search', 'searches')}${paid ? `, ${paid} of them paid` : ''}` : 'Nothing new worth searching for',
    opened.length ? `read ${plural(opened.length, 'page')} it was given first` : '',
    past.pages.length ? `picked up ${plural(past.pages.length, 'page')} from earlier research` : '',
    again ? `${plural(again, 'page')} from before to read` : '',
  ].filter(Boolean);
  return { note: parts.join('; '), result: { looks, paid, lines: lineCount } };

  async function planOnce() {
    const earlierTry = done<{ looks: number; paid: number; lineCount: number }>(step, 'planned');
    if (earlierTry) return earlierTry;
    const raw = await askJson<Record<string, unknown>>({
      system: `You plan research. You choose what to search for; you do not answer the question. Use plain search words and never put personal details in a search. ${UNTRUSTED_RULE}`,
      user: prompt,
      role: 'deep',
      maxTokens: 4000,
      signal,
    });
    signal.throwIfAborted();
    const planned = readPlan(raw.lines, {
      byId,
      first,
      mayPay: !first || !free.length,
      // A standing run asks again on purpose, and is answered only with what is newer.
      seen: (source, query) => !standing && searched.has(keyOfSearch(source, query)),
    });
    const plain = (offered.some((a) => !a.paid) ? offered.filter((a) => !a.paid) : offered).filter((a) => a.id !== 'wayback');
    const fallback = (question: string, n: number, asks = 0): PlannedLine => ({
      question, why: '', gap: '', asked: asks, searches: plain.slice(0, n).map((a) => ({ source: a.id, query: question.slice(0, 300) })),
    });
    // The first round always looks somewhere, and a question they asked is never dropped.
    if (first && !planned.length) planned.push(fallback(run.row.topic, 3));
    asked.forEach((a, i) => {
      if (!planned.some((l) => l.asked === i + 1)) planned.push(fallback(a.query, 2, i + 1));
    });

    const searches = planned.reduce((n, l) => n + l.searches.length, 0);
    const left = Math.max(0, run.limits.maxDocuments - (await readsSoFar(sessionId)));
    // The first round of a run that ends leaves something for the rounds after it.
    const room = Math.min(PAGES_PER_ROUND, run.limits.maxRounds > 1 && !standing ? Math.ceil(left * 0.6) : left);
    const take = Math.max(1, Math.min(5, Math.ceil(room / Math.max(1, searches))));
    const recent = run.scope.recency ? Date.now() - run.scope.recency.days * DAY : 0;
    const lastLook = earlier?.startedAt ? earlier.startedAt.getTime() - DAY : 0;

    return once(step, 'planned', async (tx) => {
      const steps: NewStep[] = [];
      let paid = 0;
      for (const line of planned) {
        const from = asked[line.asked - 1];
        const values = { status: 'running', startedAt: new Date(), reason: null, metrics: { round } };
        const [lead] = from
          ? await tx.update(researchLeads).set(values).where(eq(researchLeads.id, from.id)).returning({ id: researchLeads.id })
          : await tx
              .insert(researchLeads)
              .values({ ...values, sessionId, query: line.question, origin: first ? 'seed' : line.gap ? 'gap' : 'followup', originDetail: line.gap || line.why || null })
              .returning({ id: researchLeads.id });
        for (const s of line.searches) {
          const key = keyOfSearch(s.source, s.query);
          const since = Math.max(recent, standing && searched.has(key) ? lastLook : 0);
          if (byId.get(s.source)?.paid) paid += 1;
          steps.push({
            sessionId, kind: 'look', key: `look:${round}:${key}`.slice(0, 400), round,
            payload: { source: s.source, query: s.query, leadId: lead?.id ?? null, take, ...(since ? { since: new Date(since).toISOString() } : {}) },
          });
        }
      }
      await enqueue([...steps, ...restOfRound(sessionId, round)], tx);
      const set = run.recipe.setsCriteria && !criteria.length ? lines(raw.criteria, 6, 120) : [];
      const chosen = set.length >= 2 ? set : run.recipe.setsCriteria && !criteria.length ? FALLBACK_CRITERIA : null;
      await tx
        .update(researchSessions)
        .set({ round, ...(chosen ? { plan: { ...((run.row.plan ?? {}) as object), criteria: chosen } } : {}) })
        .where(eq(researchSessions.id, sessionId));
      return { looks: steps.length, paid, lineCount: planned.length };
    });
  }
});
