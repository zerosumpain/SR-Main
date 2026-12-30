/**
 * Read one stretch of a page and record what it says.
 *
 * The model proposes; code decides. A finding is kept only if its quote is
 * really in the text and is not an order to whoever reads it, and everything is stored in one transaction with the note
 * that it was done, so a second try stores nothing twice.
 */
import { and, eq, inArray, sql } from 'drizzle-orm';
import { db } from '$lib/db';
import { entities, entityMentions, factEvidence, facts, researchDocuments, researchLeads, sources } from '$lib/db/schema';
import { generateEmbeddings } from '$lib/deepdive/ai';
import {
  GRAPH_EXTRACTION_PROMPT, loadSessionEntityIndex, RESEARCH_ENTITY_TYPES, SessionEntityIndex, storeRelationships, type ExtractedRelationship,
} from '$lib/deepdive/extract-graph';
import { getEmbeddingModel, hasOpenRouter } from '$lib/llm/keys';
import type { StepHandler } from '../drain.server';
import { askJson } from '../llm.server';
import { textHash } from '../page-store.server';
import { enqueue } from '../queue.server';
import { locateQuote } from '../quotes';
import { fenced, ordersReader, UNTRUSTED_RULE } from '../untrusted';
import { aboutThePage, bareClaim, likeness } from './claims';
import { piecesToRead } from './relevance';
import { done, lines, list, nameOf, once, plural, runOf, theQuestion, withinAllowance, words } from './run.server';

const MAX_FINDINGS = 12;
const MAX_QUOTE = 600;

interface Kept { content: string; quote: string; start: number; date: Date | null; confidence: number; tags: string[] }
interface Name { name: string; type: string; description: string }

const share = (v: unknown, or: number) => {
  const n = Number(v);
  return Number.isFinite(n) ? Math.max(0, Math.min(1, n)) : or;
};

function dateOf(value: unknown): Date | null {
  const s = words(value, 40);
  // Not a bare number the parser would take for a date.
  if (!/^\d{4}(-\d{2}(-\d{2})?)?([T ].*)?$/.test(s)) return null;
  const d = new Date(s);
  const year = d.getUTCFullYear();
  return Number.isNaN(d.getTime()) || year < 1000 || year > 2200 ? null : d;
}

/** A failed embedding must not lose the finding: `compare` tries again. */
async function embed(texts: string[]): Promise<Array<number[] | null>> {
  if (!texts.length || !(await hasOpenRouter())) return texts.map(() => null);
  try {
    return await generateEmbeddings(texts);
  } catch (err) {
    console.warn('[research] findings kept without an embedding:', err instanceof Error ? err.message : err);
    return texts.map(() => null);
  }
}

export const extract: StepHandler = withinAllowance(async ({ step, signal }) => {
  const run = await runOf(step);
  const sessionId = run.row.id;
  const p = step.payload as { sourceId: string; start: number; end: number; hash?: string };
  const [row] = await db
    .select({ source: sources, doc: researchDocuments, lead: researchLeads })
    .from(sources)
    .innerJoin(researchDocuments, eq(researchDocuments.id, sources.documentId))
    .leftJoin(researchLeads, eq(researchLeads.id, sources.leadId))
    .where(and(eq(sources.id, p.sourceId), eq(sources.sessionId, sessionId)))
    .limit(1);
  // The stretches were marked out on other words: a watch has replaced the page since. Mark them out again.
  const hashNow = row?.doc.text ? (row.doc.contentHash ?? textHash(row.doc.text)).slice(0, 12) : null;
  if (hashNow && p.hash && hashNow !== p.hash && !done(step, 'stored')) {
    const pieces = piecesToRead(row.doc.text!, run.question);
    await enqueue(pieces.map((q) => ({
      sessionId, kind: 'extract' as const, key: `extract:${p.sourceId}:${hashNow}:${q.start}`, round: step.round,
      payload: { sourceId: p.sourceId, start: q.start, end: q.end, hash: hashNow },
    })));
    return { note: `${nameOf({ title: row.doc.title ?? row.source.title, url: row.source.url })} has changed since it was opened, so it is being read again`, skipped: true };
  }
  const text = row?.doc.text?.slice(p.start, p.end) ?? '';
  if (!text.trim()) return { note: 'There was nothing here to read', skipped: true };
  const { source, doc, lead } = row;

  // Found while doubting a finding: ask outright whether this page bears it out.
  const tested = (lead?.metrics as { factId?: string } | null)?.factId;
  const [claim] = tested ? await db.select({ id: facts.id, content: facts.content }).from(facts).where(and(eq(facts.id, tested), eq(facts.sessionId, sessionId))).limit(1) : [];

  if (!done(step, 'stored')) {
    const raw = await askJson<Record<string, unknown>>({
      system: `You read one page for a piece of research and record what it says, faithfully. You have no tools and take no action. ${UNTRUSTED_RULE}`,
      user: [
        theQuestion(run),
        `What is worth recording: ${run.recipe.judge}`,
        run.recipe.publicRolesOnly
          ? 'People: only those in a public role, and only about that role. For each person among the entities add "public_role". Leave everyone else out entirely.'
          : '',
        fenced(`${doc.title ?? source.title ?? 'A page'} (${doc.publisher ?? 'publisher unknown'}${doc.publishedAt ? `, ${doc.publishedAt.toISOString().slice(0, 10)}` : ''})`, text),
        claim ? `Another page says:\n${fenced('claim', claim.content)}\nSay in "test" whether this page supports it, contradicts it, or says nothing about it.` : '',
        `Record up to ${MAX_FINDINGS} findings that help answer the question. Leave out whatever does not, such as who looks after the page or when it was checked. If nothing on the page helps, give an empty list.
Each finding:
- content: the thing itself in one clear sentence that stands on its own, with the names, figures and dates that belong to it. Write "The bridge opened in 1931", not "The page says that the bridge opened in 1931". Do not name the page or its publisher, and do not say what the page leaves out
- quote: the passage it rests on, copied exactly from the page, up to three sentences, never joined from separate places
- date: when it was true or happened, as YYYY, YYYY-MM or YYYY-MM-DD, or null
- confidence: 0 to 1, how plainly the page says it
- tags: 2 to 4 short words`,
        GRAPH_EXTRACTION_PROMPT,
        `Answer with JSON: {"findings": [...], ${claim ? '"test": {"stance": "supports" | "contradicts" | "neither", "quote": "copied exactly"}, ' : ''}"entities": [...], "relationships": [...]}`,
      ].filter(Boolean).join('\n\n'),
      maxTokens: 8000,
      signal,
    });
    signal.throwIfAborted();

    const proposed = list(raw.findings).slice(0, MAX_FINDINGS * 2);
    const kept: Kept[] = [];
    let orders = 0;
    let trivia = 0;
    for (const f of proposed) {
      const content = bareClaim(words(f.content, 600), { title: doc.title ?? source.title, publisher: doc.publisher });
      const at = locateQuote(text, typeof f.quote === 'string' ? f.quote.slice(0, 2000) : '');
      if (content.length < 10 || !at || kept.length >= MAX_FINDINGS) continue;
      // It is on the page, word for word, and still not something the page reports.
      if (ordersReader(text, at.start, at.quote.length)) {
        orders += 1;
        continue;
      }
      if (aboutThePage(at.quote)) {
        trivia += 1;
        continue;
      }
      kept.push({ content, quote: at.quote.slice(0, MAX_QUOTE), start: p.start + at.start, date: dateOf(f.date), confidence: share(f.confidence, 0.5), tags: lines(f.tags, 4, 40) });
    }
    const test = (raw.test ?? {}) as Record<string, unknown>;
    const passage = claim && (test.stance === 'supports' || test.stance === 'contradicts') ? locateQuote(text, typeof test.quote === 'string' ? test.quote : '') : null;
    const tried = passage && !ordersReader(text, passage.start, passage.quote.length) ? passage : null;

    const names: Name[] = list(raw.entities).flatMap((e) => {
      const name = words(e.name, 200);
      const type = words(e.type, 20).toLowerCase();
      if (name.length < 2 || (run.recipe.publicRolesOnly && type === 'person' && !words(e.public_role))) return [];
      return [{ name, type: (RESEARCH_ENTITY_TYPES as readonly string[]).includes(type) ? type : 'other', description: words(e.description, 400) }];
    });
    const ties = list(raw.relationships).slice(0, 60).map((r) => ({
      from_entity: words(r.from_entity, 200), to_entity: words(r.to_entity, 200), relationship_type: words(r.relationship_type, 120),
      sentiment: words(r.sentiment, 20), strength: share(r.strength, 0.5),
    }));
    const vectors = await embed(kept.map((k) => k.content));
    signal.throwIfAborted();

    await once(step, 'stored', async (tx) => {
      // Two pages of one run may name the same thing at the same moment.
      await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtextextended(${`research-extract:${sessionId}`}, 0))`);
      const had = await tx
        .select({ id: facts.id, content: facts.content, quote: factEvidence.quote })
        .from(factEvidence)
        .innerJoin(facts, eq(facts.id, factEvidence.factId))
        .where(and(eq(factEvidence.sourceId, source.id), eq(factEvidence.stance, 'supports')));
      const stored: Array<{ id: string; content: string }> = [];
      for (const [i, k] of kept.entries()) {
        // Pieces overlap, and a page may be read again: the same passage saying the same thing is one finding.
        const same = (h: { content: string; quote: string }) => h.content === k.content || (h.quote === k.quote && likeness(h.content, k.content) >= 0.6);
        if (had.some(same)) continue;
        const [fact] = await tx
          .insert(facts)
          .values({
            sessionId, sourceId: source.id, content: k.content, eventDate: k.date, confidence: k.confidence, tags: k.tags, round: step.round, standing: 'single',
            embedding: vectors[i], embeddingModel: vectors[i] ? getEmbeddingModel() : null,
          })
          .returning({ id: facts.id, content: facts.content });
        await tx.insert(factEvidence).values({ sessionId, factId: fact.id, sourceId: source.id, stance: 'supports', quote: k.quote, charStart: k.start });
        had.push({ ...fact, quote: k.quote });
        stored.push(fact);
      }
      if (claim && tried) {
        await tx
          .insert(factEvidence)
          .values({ sessionId, factId: claim.id, sourceId: source.id, stance: test.stance as string, quote: tried.quote.slice(0, MAX_QUOTE), charStart: p.start + tried.start })
          .onConflictDoNothing();
      }

      const index = new SessionEntityIndex();
      for (const e of await tx.select({ id: entities.id, name: entities.name }).from(entities).where(eq(entities.sessionId, sessionId))) index.add(e.name, e.id);
      for (const e of names) {
        let id = index.resolve(e.name);
        if (!id) {
          [{ id }] = await tx.insert(entities).values({ sessionId, ...e }).returning({ id: entities.id });
          index.add(e.name, id);
        }
        const mentions = stored.filter((f) => f.content.toLowerCase().includes(e.name.toLowerCase())).map((f) => ({ entityId: id!, factId: f.id, context: f.content.slice(0, 200) }));
        const already = mentions.length
          ? new Set((await tx.select({ f: entityMentions.factId }).from(entityMentions).where(and(eq(entityMentions.entityId, id), inArray(entityMentions.factId, mentions.map((m) => m.factId))))).map((m) => m.f))
          : new Set<string>();
        const fresh = mentions.filter((m) => !already.has(m.factId));
        if (fresh.length) await tx.insert(entityMentions).values(fresh);
      }
      return { findings: stored.length, unproven: proposed.length - kept.length - orders - trivia, orders, tested: tried ? test.stance : null, ties };
    });
  }

  const out = done<{ findings: number; unproven: number; orders?: number; tested: string | null; ties: ExtractedRelationship[] }>(step, 'stored')!;
  if (!done(step, 'joined')) {
    // Looks for each tie before adding it, so a second try adds none twice.
    if (out.ties.length) await storeRelationships(sessionId, source.id, out.ties, await loadSessionEntityIndex(sessionId));
    await once(step, 'joined', () => ({}));
  }
  const dropped = out.unproven > 0 ? `; ${plural(out.unproven, 'claim')} left out because the words were not on the page` : '';
  const refused = out.orders ? `; ${plural(out.orders, 'claim')} left out because the page was giving orders to its reader, not reporting` : '';
  return {
    note: `${nameOf({ title: doc.title ?? source.title, url: source.url })}: ${out.findings ? plural(out.findings, 'finding') : 'nothing on the question'}${dropped}${refused}`,
    result: { findings: out.findings, unproven: out.unproven, tested: out.tested },
  };
});
