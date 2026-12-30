/**
 * Doubt what the answer will rest on.
 *
 * For most kinds of research: look for evidence against the findings that have
 * one source or are in dispute. For creative research: make the ideas, then look
 * for each one existing already. What turns up is read in the next round. Like
 * planning, this step writes searches and sees only public findings.
 */
import { and, eq, isNull } from 'drizzle-orm';
import { db } from '$lib/db';
import { facts, researchLeads } from '$lib/db/schema';
import { AllowanceSpent } from '$lib/context/research-step';
import type { StepHandler } from '../drain.server';
import { SOURCE_HINTS } from '../kinds';
import { askJson } from '../llm.server';
import { adapterFor } from '../sources/registry';
import { fenced, UNTRUSTED_RULE } from '../untrusted';
import { lookUp, sourceFits } from './look-up.server';
import { overlap } from './relevance';
import { done, list, once, plural, privateFactIds, roundsSoFar, runOf, theQuestion, withinAllowance, words } from './run.server';

const MAX_TESTS = 4;
const PAGES_PER_TEST = 2;

type Test = { leadId: string; source: string; query: string };

export const challenge: StepHandler = withinAllowance(async ({ step, signal }) => {
  const run = await runOf(step);
  const sessionId = run.row.id;
  if ((await roundsSoFar(sessionId)) >= run.limits.maxRounds) return { note: 'No round left in which to read what doubting would find', skipped: true };

  let tests = done<{ tests: Test[] }>(step, 'asked')?.tests;
  if (!tests) {
    const ideas = run.recipe.tests === 'idea';
    const hidden = await privateFactIds(sessionId);
    const already = new Set(
      (await db.select({ metrics: researchLeads.metrics }).from(researchLeads).where(and(eq(researchLeads.sessionId, sessionId), eq(researchLeads.origin, 'hypothesis'))))
        .map((l) => (l.metrics as { factId?: string } | null)?.factId),
    );
    const rows = (await db.select().from(facts).where(and(eq(facts.sessionId, sessionId), isNull(facts.dismissedAt))))
      .filter((f) => !hidden.has(f.id))
      .map((f) => ({ ...f, weight: overlap(run.question, f.content) + f.confidence * 0.5 + (f.standing === 'disputed' ? 0.3 : 0) }))
      .sort((a, b) => b.weight - a.weight);
    if (!rows.some((f) => f.round === step.round)) return { note: 'Nothing new to doubt', skipped: true };
    const weak = ideas ? rows.slice(0, 25) : rows.filter((f) => (f.standing === 'single' || f.standing === 'disputed') && !already.has(f.id)).slice(0, 10);
    if (!weak.length) return { note: 'Everything the answer rests on has more than one publisher behind it', skipped: true };
    const free = run.recipe.sources.filter((id) => id !== 'wayback' && sourceFits(id, run.scope) && adapterFor(id)?.paid === false && !adapterFor(id)?.available);
    if (!free.length) return { note: 'There is no free source to test the findings with', skipped: true };

    const raw = await askJson<Record<string, unknown>>({
      system: `You test research. You write searches; you do not decide who is right. ${UNTRUSTED_RULE}`,
      user: [
        theQuestion(run),
        run.recipe.doubter,
        fenced('findings', weak.map((f, i) => `${i + 1}. ${f.content} (${f.standing})`).join('\n')),
        `Sources:\n${free.map((id) => `- ${id}: ${SOURCE_HINTS[id] ?? id}`).join('\n')}`,
        ideas
          ? `Answer with JSON: {"tests": [{"idea": "the idea in two sentences: what it is, which findings it borrows from, and the strongest reason it would fail", "source": "an id", "query": "the search most likely to find it already done"}]}. Three to ${MAX_TESTS} ideas that differ in kind.`
          : `Answer with JSON: {"tests": [{"finding": 1, "source": "an id", "query": "worded to find what would contradict it, not to repeat it"}]}. At most ${MAX_TESTS}, only for findings the answer would depend on.`,
      ].join('\n\n'),
      role: ideas ? 'deep' : 'fast',
      signal,
    });
    signal.throwIfAborted();
    const wanted = list(raw.tests).flatMap((t) => {
      const finding = ideas ? null : weak[Number(t.finding) - 1];
      const about = ideas ? words(t.idea, 600) : finding?.content;
      const [source, query] = [words(t.source, 40), words(t.query, 300)];
      return about && query.length > 1 && free.includes(source) ? [{ about, factId: finding?.id, source, query }] : [];
    }).slice(0, MAX_TESTS);

    ({ tests } = await once(step, 'asked', async (tx) => {
      const out: Test[] = [];
      for (const w of wanted) {
        const [lead] = await tx
          .insert(researchLeads)
          .values({
            sessionId, query: w.query, origin: 'hypothesis', originDetail: w.about, status: 'running', startedAt: new Date(),
            metrics: { round: step.round, ...(w.factId ? { factId: w.factId } : { idea: true }) },
          })
          .returning({ id: researchLeads.id });
        out.push({ leadId: lead.id, source: w.source, query: w.query });
      }
      return { tests: out };
    }));
  }

  let found = 0;
  let unanswered = 0;
  for (const [i, t] of tests.entries()) {
    try {
      const { sourceIds } = await lookUp(step, run, { mark: `searched:${i}`, source: t.source, query: t.query, take: PAGES_PER_TEST, leadId: t.leadId }, signal);
      found += sourceIds.length;
    } catch (err) {
      signal.throwIfAborted();
      // Out of allowance is not a source failing: the step waits, and the test is made another day.
      if (err instanceof AllowanceSpent) throw err;
      // One source not answering is no reason to drop the other tests.
      console.warn('[research] a test search failed:', err instanceof Error ? err.message : err);
      await db.update(researchLeads).set({ status: 'failed', reason: 'The source did not answer', completedAt: new Date() }).where(eq(researchLeads.id, t.leadId));
      unanswered += 1;
    }
  }
  const what = run.recipe.tests === 'idea' ? 'idea' : 'finding';
  return {
    note: tests.length
      ? `Tested ${plural(tests.length, what)}: ${found ? `${plural(found, 'page')} to read that may say otherwise` : 'nothing found that says otherwise'}${unanswered ? `; ${plural(unanswered, 'search', 'searches')} went unanswered` : ''}`
      : `No ${what} worth testing`,
    result: { tests: tests.length, found, unanswered },
  };
});
