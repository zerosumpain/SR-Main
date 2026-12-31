/**
 * Write the answer from the findings, with every sentence tied to its pages.
 *
 * This step may read findings from the owner's own files, and has no way to
 * search. Code takes out citations that do not resolve, counts the
 * statements that carry one, asks once more when too few do, and marks what is still bare.
 */
import { and, eq, isNull, sql } from 'drizzle-orm';
import { db } from '$lib/db';
import { factEvidence, facts, researchDocuments, researchLeads, researchSessions, researchUpdates, sources } from '$lib/db/schema';
import type { StepHandler } from '../drain.server';
import { askJson } from '../llm.server';
import { fenced, UNTRUSTED_RULE } from '../untrusted';
import type { StepReport } from '../types';
import { citedNumbers, dropUnknown, forTheReader, markUnsourced, measureCited, plainWords, shareCited, tame } from './citations';
import { overlap } from './relevance';
import { done, lines, list, nameOf, once, plural, runOf, theQuestion, withinAllowance, words, type Run } from './run.server';

/** What fits in one prompt with room to think. */
const MAX_FINDINGS = 90;
const QUOTE_CHARS = 220;
const NEWS_PER_ROUND = 5;

type Evidence = { number: number; stance: string; quote: string };
interface Finding { id: string; content: string; standing: string; round: number; at: Date; weight: number; evidence: Evidence[] }
interface SourceLine { id: string; number: number; name: string; publisher: string | null; date: Date | null; kind: string; licence: string | null; abstractOnly: boolean }

const WEIGHT: Record<string, number> = { agreed: 1, disputed: 0.9, single: 0.4, contradicted: 0.2 };

async function material(run: Run): Promise<{ findings: Finding[]; sources: Map<number, SourceLine> }> {
  const rows = await db
    .select({ fact: facts, stance: factEvidence.stance, quote: factEvidence.quote, source: sources, doc: researchDocuments })
    .from(factEvidence)
    .innerJoin(facts, eq(facts.id, factEvidence.factId))
    .innerJoin(sources, eq(sources.id, factEvidence.sourceId))
    .innerJoin(researchDocuments, eq(researchDocuments.id, sources.documentId))
    .where(and(eq(factEvidence.sessionId, run.row.id), isNull(facts.dismissedAt)))
    .orderBy(sources.number);
  const byId = new Map<string, Finding>();
  const all = new Map<number, SourceLine>();
  for (const r of rows) {
    if (r.source.number === null) continue;
    all.set(r.source.number, {
      id: r.source.id, number: r.source.number, name: nameOf({ title: r.source.title, url: r.source.url }), publisher: r.source.domain,
      date: r.doc.publishedAt, kind: r.doc.kind, licence: r.doc.licence, abstractOnly: r.doc.fetchedBy === 'api',
    });
    const f = byId.get(r.fact.id) ?? {
      id: r.fact.id, content: r.fact.content, standing: r.fact.standing ?? 'single', round: r.fact.round ?? 0, at: r.fact.discoveredAt, evidence: [],
      weight: (WEIGHT[r.fact.standing ?? 'single'] ?? 0.4) + 2 * overlap(run.question, r.fact.content) + 0.5 * r.fact.confidence,
    };
    f.evidence.push({ number: r.source.number, stance: r.stance, quote: r.quote });
    byId.set(r.fact.id, f);
  }
  const findings = [...byId.values()].sort((a, b) => b.weight - a.weight).slice(0, MAX_FINDINGS);
  const used = new Set(findings.flatMap((f) => f.evidence.map((e) => e.number)));
  return { findings, sources: new Map([...all].filter(([n]) => used.has(n))) };
}

const day = (d: Date) => d.toISOString().slice(0, 10);

function sayFinding(f: Finding, i: number): string {
  const side = (stance: string) =>
    f.evidence.filter((e) => e.stance === stance).slice(0, 4).map((e) => `[${e.number}] "${e.quote.replace(/\s+/g, ' ').slice(0, QUOTE_CHARS)}"`).join(' ');
  const against = side('contradicts');
  return `F${i + 1} (${f.standing}) ${f.content}\n   for: ${side('supports')}${against ? `\n   against: ${against}` : ''}`;
}

function saySource(s: SourceLine): string {
  const more = [
    s.publisher,
    // For a repository the date is its last change, as the site that holds it reports it.
    s.date ? (s.kind === 'repo' ? `last changed ${day(s.date)}` : day(s.date)) : null,
    s.kind === 'repo' && s.licence ? `licence ${s.licence}` : null,
    s.abstractOnly ? 'only the abstract was read' : null,
  ].filter(Boolean);
  return `[${s.number}] ${s.name}${more.length ? ` (${more.join(', ')})` : ''}`;
}

/** Creative research: what became of each idea that was looked for elsewhere. */
async function ideasChecked(run: Run): Promise<string> {
  const leads = (await db.select().from(researchLeads).where(and(eq(researchLeads.sessionId, run.row.id), eq(researchLeads.origin, 'hypothesis')))).filter((l) => (l.metrics as { idea?: boolean } | null)?.idea);
  if (!leads.length) return 'No idea has been checked against what exists yet. Call none of them new.';
  const out: string[] = [];
  for (const l of leads) {
    const found = await db.select({ number: sources.number, title: sources.title, url: sources.url, state: sources.readState }).from(sources).where(eq(sources.leadId, l.id));
    const read = found.filter((s) => s.state === 'read' || s.state === 'used');
    const result =
      l.status === 'failed' ? 'NOT CHECKED: the source did not answer'
      : read.length ? `checked; the nearest things found: ${read.map((s) => `[${s.number}] ${nameOf(s)}`).join(', ')}`
      : found.length || l.status === 'running' ? 'NOT CHECKED YET'
      : 'checked; nothing like it found';
    out.push(`- ${l.originDetail}\n  ${result}`);
  }
  return out.join('\n');
}

type Draft = Pick<StepReport, 'executive_summary' | 'answer' | 'sections' | 'open_questions' | 'would_change' | 'cited'> & { tables: NonNullable<StepReport['tables']> };

/** The answer is often written under the sections' own titles. */
const ourHeadings = (run: Run) => new Set(run.recipe.sections.filter((s) => s.ours).map((s) => s.title.toLowerCase()));
const isOurs = (run: Run, key: string) => !!run.recipe.sections.find((s) => s.key === key)?.ours;

function tidyDraft(raw: Record<string, unknown>, run: Run, known: ReadonlySet<number>, criteria: string[]): Draft {
  const md = (v: unknown, max: number) => (typeof v === 'string' ? forTheReader(dropUnknown(tame(v.replace(/\u0000/g, '').slice(0, max)), known)) : '');
  const plain = (v: string) => forTheReader(plainWords(v));
  const given = new Map(list(raw.sections).map((s) => [words(s.key, 40), s.markdown]));
  const sections = run.recipe.sections.map((s) => ({ key: s.key, title: s.title, markdown: md(given.get(s.key), 12_000) })).filter((s) => s.markdown);
  const answer = md(raw.answer, 12_000);
  const tables = (run.recipe.tables ?? []).flatMap((t, i) => {
    const [first, ...rest] = t.columns;
    const columns = run.recipe.setsCriteria ? [first, ...criteria, ...rest] : t.columns;
    const rows = (list(raw.tables)[i]?.rows as unknown[] | undefined) ?? [];
    const cells = (Array.isArray(rows) ? rows : [])
      .filter((r): r is unknown[] => Array.isArray(r))
      .slice(0, 20)
      .map((r) => columns.map((_, c) => md(typeof r[c] === 'number' ? String(r[c]) : r[c], 400).replace(/\s+/g, ' ')))
      .filter((r) => r.some(Boolean));
    return cells.length ? [{ title: t.title, columns, rows: cells }] : [];
  });
  return {
    executive_summary: plain(typeof raw.summary === 'string' ? raw.summary : '').slice(0, 1200),
    answer, sections, tables,
    open_questions: lines(raw.open_questions, 6).map(plain),
    would_change: lines(raw.would_change, 6).map(plain),
    cited: measureCited([{ markdown: answer, ours: ourHeadings(run) }, ...sections.map((s) => ({ markdown: s.markdown, ours: isOurs(run, s.key) }))], known),
  };
}

const SAYS_SO = /\b(disagree|disput|conflict|contradict|contest|differ|at odds|not settled|unsettled|divided|in doubt)/i;

/** Did the conclusion itself move, or only its wording? Read by a fresh pair of eyes, and by code first. */
async function whatChanged(run: Run, before: string, now: string, signal: AbortSignal): Promise<string | null> {
  if (before.trim() === now.trim()) return null;
  const raw = await askJson<Record<string, unknown>>({
    system: `You compare two answers to one question. ${UNTRUSTED_RULE}`,
    user: `Question: ${run.row.topic}\n\n${fenced('earlier answer', before)}\n\n${fenced('later answer', now)}\n\nWould someone who acted on the earlier answer now do or believe something different? New detail, better evidence or other wording is not a change.\nAnswer with JSON: {"changed": true or false, "what": "one plain sentence saying what is different, or empty"}`,
    signal,
  });
  return raw.changed === true ? words(raw.what, 300) || 'The answer is different from last time' : null;
}

type Saved = { wrote: boolean; note: string; changed?: boolean; cited?: StepReport['cited'] };
const outcome = ({ note, ...result }: Saved) => ({ note, result, skipped: !result.wrote });

export const write: StepHandler = withinAllowance(async ({ step, signal }) => {
  const run = await runOf(step);
  const sessionId = run.row.id;
  // The answer is in place and only the record of it was lost.
  const finished = done<Saved>(step, 'saved');
  if (finished) return outcome(finished);
  const before = run.row.report as StepReport | null;
  const { findings, sources: cited } = await material(run);
  if (!findings.length) return { note: 'Nothing has been found to write about yet', result: { wrote: false }, skipped: true };

  if (before?.engine === 'steps' && !done(step, 'draft')) {
    const since = new Date(before.writtenAt);
    const [{ n }] = await db.select({ n: sql<number>`count(*)::int` }).from(factEvidence).where(and(eq(factEvidence.sessionId, sessionId), sql`${factEvidence.createdAt} > ${since}`));
    if (!n) return { note: 'The answer already covers everything found', result: { wrote: false }, skipped: true };
  }

  const known = new Set(cited.keys());
  const criteria = lines((run.row.plan as { criteria?: unknown } | null)?.criteria, 6, 120);
  const disputed = findings.filter((f) => f.standing === 'disputed' || f.standing === 'contradicted');
  const tables = (run.recipe.tables ?? []).map((t) => {
    const [first, ...rest] = t.columns;
    return `"${t.title}" with the columns ${(run.recipe.setsCriteria ? [first, ...criteria, ...rest] : t.columns).join(' | ')}`;
  });
  const prompt = [
    theQuestion(run),
    `How to write this kind of answer: ${run.recipe.writer}`,
    criteria.length ? `The criteria, set before any option was looked at: ${criteria.join('; ')}` : '',
    `What was found, each with its standing and the pages behind it. "agreed" means different publishers say so; "single" means one does; "disputed" and "contradicted" mean others say otherwise.\n${fenced('findings', findings.map(sayFinding).join('\n'))}`,
    `The pages:\n${fenced('pages', [...cited.values()].map(saySource).join('\n'))}`,
    run.recipe.tests === 'idea' ? `Ideas looked for elsewhere:\n${fenced('ideas', await ideasChecked(run))}` : '',
    `Rules:
- Use only these findings. Add nothing from memory.
- Put the page number in square brackets, like [4] or [4, 7], at the end of every sentence that states something found. Never cite a number that is not listed, and never cite F numbers.
- Keep what a page says and your own judgement in separate sentences. Cite the first. Judgement needs no number, and gives no fact as its reason.
- Say "one source says" when a finding is single and the point matters. Never state a contradicted finding as true.
- The reader sees only your answer. Never mention findings, their standing or what you were given. Where the pages leave something out that matters, say once "The pages do not say" and what.
- Where sources disagree, give both sides and say so in the summary too.
- British English, plain words, short sentences. No links, no pictures.`,
    `Answer with JSON: {"summary": "two or three sentences that answer the question, with no citations", "answer": "the full answer in Markdown", "sections": [{"key": "...", "markdown": "..."}], ${tables.length ? '"tables": [{"rows": [["cell", ...], ...]}], ' : ''}"open_questions": ["only what more looking could settle and would matter to the answer"], "would_change": ["what would change this answer"]}`,
    `Sections, by key:\n${run.recipe.sections.map((s) => `- ${s.key}: ${s.title}. ${s.brief}`).join('\n')}`,
    tables.length ? `Tables, in this order: ${tables.join('; ')}. Give rows only.` : '',
  ].filter(Boolean).join('\n\n');

  const ask = async (extra = '') => {
    const raw = await askJson<Record<string, unknown>>({
      system: `You write up research for one reader. You have no tools. ${UNTRUSTED_RULE}`,
      user: extra ? `${prompt}\n\n${extra}` : prompt,
      role: 'deep',
      maxTokens: 12_000,
      signal,
    });
    signal.throwIfAborted();
    const draft = tidyDraft(raw, run, known, criteria);
    if (!draft.executive_summary || (!draft.answer && !draft.sections.length)) throw new Error('The answer came back empty.');
    return draft;
  };

  let draft = done<Draft>(step, 'draft');
  if (!draft) {
    const first = await ask();
    draft = await once(step, 'draft', () => first);
  }
  // Once more, and once only: a try that ended during the second asking keeps the first draft.
  if (shareCited(draft.cited) < run.recipe.citedAtLeast && !done(step, 'asked-again')) {
    await once(step, 'asked-again', () => ({}));
    const share = Math.round(shareCited(draft.cited) * 100);
    const second = await ask(`An earlier attempt gave a source for only ${share}% of what it states as fact. Give one for every sentence that states something found, and leave out what you cannot source.`);
    if (shareCited(second.cited) > shareCited(draft.cited)) draft = await once(step, 'second-draft', () => second);
  }
  draft = done<Draft>(step, 'second-draft') ?? draft;

  let change = done<{ what: string | null }>(step, 'compared');
  if (!change) {
    let what: string | null = null;
    if (before?.executive_summary) {
      try {
        what = await whatChanged(run, before.executive_summary, draft.executive_summary, signal);
      } catch (err) {
        signal.throwIfAborted();
        // Not knowing is not a reason to interrupt anyone.
        console.warn('[research] old and new answers not compared:', err instanceof Error ? err.message : err);
      }
    }
    change = await once(step, 'compared', () => ({ what }));
  }

  const summary = disputed.length && !SAYS_SO.test(draft.executive_summary)
    ? `${draft.executive_summary} Sources disagree on this: ${plainWords(disputed[0].content).replace(/[.\s]+$/, '')}.`
    : draft.executive_summary;
  const report: StepReport = {
    engine: 'steps',
    round: step.round,
    writtenAt: new Date().toISOString(),
    executive_summary: summary,
    answer: markUnsourced(draft.answer, known, ourHeadings(run)),
    sections: draft.sections.map((s) => ({ ...s, markdown: markUnsourced(s.markdown, known, isOurs(run, s.key)) })),
    ...(draft.tables.length ? { tables: draft.tables } : {}),
    disputes: disputed.slice(0, 12).map((f) => ({ headline: f.content, factIds: [f.id] })),
    open_questions: draft.open_questions,
    would_change: draft.would_change,
    cited: draft.cited,
  };
  const numbersUsed = new Set(citedNumbers([report.answer, ...report.sections.map((s) => s.markdown), ...(report.tables ?? []).flatMap((t) => t.rows.flat())].join('\n')));
  const sinceLast = before ? new Date(before.writtenAt) : new Date(0);
  const news = findings.filter((f) => f.at > sinceLast).slice(0, NEWS_PER_ROUND);

  const percent = Math.round(shareCited(report.cited) * 100);
  const did = before ? (change.what ? 'Rewrote the answer: the conclusion changed' : 'Brought the answer up to date') : 'Wrote the answer';
  const written = `${did} from ${plural(findings.length, 'finding')}; ${percent}% of the facts it states give a source`;
  return outcome(await once<Saved>(step, 'saved', async (tx) => {
    const [row] = await tx.select({ status: researchSessions.status }).from(researchSessions).where(eq(researchSessions.id, sessionId)).for('update');
    // Stopped while this was being written: what was there when it stopped is what stays.
    if (!row || (row.status !== 'working' && row.status !== 'paused')) return { wrote: false, note: 'The run was stopped before this answer was finished' };
    await tx.update(researchSessions).set({ report }).where(eq(researchSessions.id, sessionId));
    for (const s of cited.values()) if (numbersUsed.has(s.number)) await tx.update(sources).set({ readState: 'used' }).where(eq(sources.id, s.id));
    const idsOf = (f: Finding) => [...cited.values()].filter((s) => f.evidence.some((e) => e.number === s.number)).map((s) => s.id);
    const told = [
      ...news.map((f) => ({ sessionId, kind: 'finding', headline: f.content.slice(0, 300), factIds: [f.id], sourceIds: idsOf(f) })),
      ...(before
        ? change!.what ? [{ sessionId, kind: 'changed-mind', headline: change!.what, body: summary, material: true }] : []
        : [{ sessionId, kind: 'answer', headline: 'First answer', body: summary }]),
    ];
    if (told.length) await tx.insert(researchUpdates).values(told);
    return { wrote: true, note: written, changed: !!change!.what, cited: report.cited };
  }));
}, { writes: true });
