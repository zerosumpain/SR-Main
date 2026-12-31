/**
 * Put the findings side by side: join those that say the same thing, keeping
 * every source, mark those that conflict, and work out how each one stands.
 */
import { and, eq, inArray, isNull, sql } from 'drizzle-orm';
import { db } from '$lib/db';
import { entityMentions, factEvidence, facts, relationships, researchLeads, researchSteps, sources } from '$lib/db/schema';
import { AllowanceSpent } from '$lib/context/research-step';
import { generateEmbeddings } from '$lib/deepdive/ai';
import { getEmbeddingModel, hasOpenRouter } from '$lib/llm/keys';
import type { StepHandler } from '../drain.server';
import { askJson } from '../llm.server';
import { weigh, type Voice } from '../standing';
import { fenced, UNTRUSTED_RULE } from '../untrusted';
import { alike, opposed, plainlySame, sameNumbers, saysMore, wordsOf } from './claims';
import { done, list, once, plural, runOf, type Run } from './run.server';

/** Cosine distance: under this, two findings are about the same thing and worth a second look. */
const CLOSE = 0.3;
/** Without embeddings, the share of words in common that is worth a second look. */
const CLOSE_WORDS = 0.35;
const PAIRS_ASKED = 20;
const BATCHES = 2;

interface Row { id: string; content: string; round: number; at: number; bare: boolean }
type Pair = { a: Row; b: Row; near: number };

const rowsOf = async (sessionId: string): Promise<Row[]> =>
  (await db.select({ id: facts.id, content: facts.content, round: facts.round, at: facts.discoveredAt, model: facts.embeddingModel }).from(facts).where(eq(facts.sessionId, sessionId)))
    .map((f) => ({ id: f.id, content: f.content, round: f.round ?? 0, at: f.at.getTime(), bare: !f.model }))
    .sort((x, y) => x.round - y.round || x.at - y.at || (x.id < y.id ? -1 : 1));

/** Embed what an earlier step could not. */
async function fillEmbeddings(sessionId: string): Promise<void> {
  const bare = await db.select({ id: facts.id, content: facts.content }).from(facts).where(and(eq(facts.sessionId, sessionId), isNull(facts.embedding))).limit(48);
  if (!bare.length || !(await hasOpenRouter())) return;
  try {
    const vectors = await generateEmbeddings(bare.map((f) => f.content));
    for (const [i, f] of bare.entries()) await db.update(facts).set({ embedding: vectors[i], embeddingModel: getEmbeddingModel() }).where(eq(facts.id, f.id));
  } catch (err) {
    console.warn('[research] comparing by words, without embeddings:', err instanceof Error ? err.message : err);
  }
}

/** Pairs with at least one finding new this round, nearest first. */
async function closePairs(sessionId: string, round: number): Promise<Pair[]> {
  const rows = await rowsOf(sessionId);
  const byId = new Map(rows.map((r) => [r.id, r]));
  const place = new Map(rows.map((r, i) => [r.id, i]));
  const out = new Map<string, Pair>();
  const res = await db.execute(sql`
    SELECT a.id AS a, b.id AS b, a.embedding <=> b.embedding AS d
    FROM fact a JOIN fact b ON b.session_id = a.session_id AND b.id <> a.id AND b.embedding_model = a.embedding_model
    WHERE a.session_id = ${sessionId} AND a.round = ${round} AND a.embedding IS NOT NULL AND b.embedding IS NOT NULL
      AND (b.round < a.round OR (b.round = a.round AND b.id < a.id)) AND a.embedding <=> b.embedding < ${CLOSE}
    ORDER BY d LIMIT 200
  `);
  const add = (x: Row, y: Row, near: number) => {
    const [a, b] = place.get(x.id)! < place.get(y.id)! ? [x, y] : [y, x];
    const key = `${a.id}|${b.id}`;
    if (near > (out.get(key)?.near ?? -1)) out.set(key, { a, b, near });
  };
  for (const r of res.rows as Array<{ a: string; b: string; d: number }>) add(byId.get(r.a)!, byId.get(r.b)!, 1 - Number(r.d));
  // By words where an embedding is missing.
  const said = new Map(rows.map((r) => [r.id, wordsOf(r.content)]));
  for (const y of rows.filter((r) => r.round === round)) {
    for (const x of rows.slice(0, place.get(y.id))) {
      if (!x.bare && !y.bare) continue;
      const near = alike(said.get(x.id)!, said.get(y.id)!);
      if (near >= CLOSE_WORDS) add(x, y, near);
    }
  }
  return [...out.values()].sort((p, q) => q.near - p.near);
}

/** Make two findings one. Every source, name and tie of the second goes to the first; nothing is thrown away but the wording. */
async function join(sessionId: string, keep: string, drop: string, o: { wordingOfSecond?: boolean } = {}): Promise<boolean> {
  return db.transaction(async (tx) => {
    const both = await tx.select({ id: facts.id }).from(facts).where(and(eq(facts.sessionId, sessionId), inArray(facts.id, [keep, drop]))).orderBy(facts.id).for('update');
    if (both.length < 2) return false;
    await tx.execute(sql`
      INSERT INTO fact_evidence (session_id, fact_id, source_id, stance, quote, char_start, created_at)
      SELECT session_id, ${keep}, source_id, stance, quote, char_start, created_at FROM fact_evidence WHERE fact_id = ${drop}
      ON CONFLICT DO NOTHING
    `);
    await tx.execute(sql`
      DELETE FROM entity_mention m USING entity_mention k WHERE m.fact_id = ${drop} AND k.fact_id = ${keep} AND k.entity_id = m.entity_id
    `);
    await tx.update(entityMentions).set({ factId: keep }).where(eq(entityMentions.factId, drop));
    await tx.update(relationships).set({ fromFactId: keep }).where(eq(relationships.fromFactId, drop));
    await tx.update(relationships).set({ toFactId: keep }).where(eq(relationships.toFactId, drop));
    await tx.update(facts).set({ refutesFactId: null }).where(eq(facts.refutesFactId, drop));
    // A search testing the second finding now tests the first.
    await tx.execute(sql`
      UPDATE research_lead SET metrics = jsonb_set(metrics, '{factId}', to_jsonb(${keep}::text)) WHERE session_id = ${sessionId} AND metrics->>'factId' = ${drop}
    `);
    if (o.wordingOfSecond) {
      await tx.execute(sql`
        UPDATE fact k SET content = d.content, embedding = d.embedding, embedding_model = d.embedding_model FROM fact d WHERE k.id = ${keep} AND d.id = ${drop}
      `);
    }
    await tx.delete(facts).where(eq(facts.id, drop));
    return true;
  });
}

/** Each finding's own evidence speaks against the other. */
async function setAgainst(sessionId: string, a: string, b: string): Promise<boolean> {
  const evidence = await db
    .select()
    .from(factEvidence)
    .where(and(eq(factEvidence.sessionId, sessionId), inArray(factEvidence.factId, [a, b]), eq(factEvidence.stance, 'supports')));
  const [forA, forB] = [a, b].map((id) => evidence.filter((e) => e.factId === id));
  // One page at odds with itself is a page to read more carefully, not two sides.
  const only = (mine: typeof evidence, theirs: typeof evidence) => mine.filter((e) => !theirs.some((t) => t.sourceId === e.sourceId));
  const rows = [
    ...only(forB, forA).map((e) => ({ sessionId, factId: a, sourceId: e.sourceId, stance: 'contradicts', quote: e.quote, charStart: e.charStart })),
    ...only(forA, forB).map((e) => ({ sessionId, factId: b, sourceId: e.sourceId, stance: 'contradicts', quote: e.quote, charStart: e.charStart })),
  ];
  if (!rows.length) return false;
  await db.insert(factEvidence).values(rows).onConflictDoNothing();
  return true;
}

type Judged = { pairs: Array<{ a: string; b: string; verdict: string }> };

async function judge(run: Run, pairs: Pair[], signal: AbortSignal): Promise<Judged> {
  const raw = await askJson<Record<string, unknown>>({
    system: `You compare pairs of findings taken from different pages. ${UNTRUSTED_RULE}`,
    user: [
      `They come from research on: ${run.row.topic}`,
      fenced('pairs', pairs.map((p, i) => `${i + 1}. A: ${p.a.content}\n   B: ${p.b.content}`).join('\n')),
      `For each pair say:
- "same" if they state the same thing, with the same figures. Other words, or a small detail that only one gives, do not make them different
- "conflict" if they give different answers to one question about the same thing: they cannot both be right, or two studies of the same effect came out differently, however many people each one studied. Different years, places or kinds of people are not a conflict
- "different" otherwise
Answer with JSON: {"pairs": [{"pair": 1, "verdict": "same" | "conflict" | "different"}]}`,
    ].join('\n\n'),
    signal,
  });
  return {
    pairs: list(raw.pairs).flatMap((v) => {
      const p = pairs[Number(v.pair) - 1];
      return p && typeof v.verdict === 'string' ? [{ a: p.a.id, b: p.b.id, verdict: v.verdict }] : [];
    }),
  };
}

/** Work out every finding's standing from its evidence. Returns how many earlier findings moved. */
async function settleStanding(sessionId: string, round: number, studies: boolean): Promise<number> {
  const evidence = await db
    .select({ factId: factEvidence.factId, sourceId: factEvidence.sourceId, stance: factEvidence.stance, quote: factEvidence.quote, publisher: sources.domain })
    .from(factEvidence)
    .innerJoin(sources, eq(sources.id, factEvidence.sourceId))
    .where(eq(factEvidence.sessionId, sessionId));
  const voices = new Map<string, Voice[]>();
  for (const e of evidence) voices.set(e.factId, [...(voices.get(e.factId) ?? []), e as Voice]);
  let moved = 0;
  for (const f of await db.select({ id: facts.id, standing: facts.standing, agree: facts.sourceAgreement, round: facts.round }).from(facts).where(eq(facts.sessionId, sessionId))) {
    const v = voices.get(f.id);
    if (!v) continue;
    const { standing: weighed, supporting } = weigh(v);
    // Studies that came out otherwise leave the question open. They do not make this one's own result untrue.
    const standing = studies && weighed === 'contradicted' && supporting ? 'disputed' : weighed;
    if (standing === f.standing && supporting === f.agree) continue;
    await db.update(facts).set({ standing, sourceAgreement: supporting }).where(eq(facts.id, f.id));
    if (standing !== f.standing && (f.round ?? 0) < round) moved += 1;
  }
  return moved;
}

/** Say what became of each line of enquiry looked into this round. */
async function closeLeads(sessionId: string): Promise<void> {
  const open = await db.select().from(researchLeads).where(and(eq(researchLeads.sessionId, sessionId), eq(researchLeads.status, 'running')));
  if (!open.length) return;
  const looks = (await db.select({ payload: researchSteps.payload, status: researchSteps.status }).from(researchSteps).where(and(eq(researchSteps.sessionId, sessionId), eq(researchSteps.kind, 'look')))) as Array<{ payload: { leadId?: string }; status: string }>;
  for (const lead of open) {
    const [n] = await db
      .select({ pages: sql<number>`count(distinct ${sources.id})::int`, findings: sql<number>`count(distinct ${factEvidence.factId})::int` })
      .from(sources)
      .leftJoin(factEvidence, eq(factEvidence.sourceId, sources.id))
      .where(and(eq(sources.sessionId, sessionId), eq(sources.leadId, lead.id)));
    const mine = looks.filter((l) => l.payload.leadId === lead.id);
    const failed = mine.length > 0 && mine.every((l) => l.status === 'failed');
    const unasked = mine.length > 0 && mine.every((l) => l.status === 'skipped');
    const [status, reason] = n.findings
      ? ['productive', `${plural(n.findings, 'finding')} from ${plural(n.pages, 'page')}`]
      : failed ? ['failed', 'The sources did not answer']
      : unasked ? ['pruned', lead.reason ?? 'Not looked into']
      : ['exhausted', n.pages ? `${plural(n.pages, 'page')} read, with nothing on it` : 'Nothing new found'];
    await db
      .update(researchLeads)
      .set({ status, reason, score: n.findings, completedAt: new Date(), metrics: { ...((lead.metrics ?? {}) as object), ...n } })
      .where(eq(researchLeads.id, lead.id));
  }
}

export const compare: StepHandler = async ({ step, signal }) => {
  const run = await runOf(step);
  const sessionId = run.row.id;
  await fillEmbeddings(sessionId);
  signal.throwIfAborted();

  let joined = 0;
  const certain = async () => {
    const pairs = await closePairs(sessionId, step.round);
    const gone = new Set<string>();
    for (const { a, b } of pairs) {
      if (gone.has(a.id) || gone.has(b.id) || !plainlySame(a.content, b.content)) continue;
      if (await join(sessionId, a.id, b.id)) joined += 1;
      gone.add(b.id);
    }
    return pairs.filter((p) => !gone.has(p.a.id) && !gone.has(p.b.id));
  };
  let pairs = await certain();

  let conflicts = 0;
  const settled = new Set<string>();
  const allContent = new Map((await rowsOf(sessionId)).map((r) => [r.id, r.content]));
  for (let i = 0; i < BATCHES; i += 1) {
    let verdicts = done<Judged>(step, `judged:${i}`);
    if (!verdicts) {
      const ask = pairs.filter((p) => !settled.has(`${p.a.id}|${p.b.id}`)).slice(0, PAIRS_ASKED);
      // Joining and weighing need no model, so they are done whatever is left.
      if (!ask.length) break;
      const answer = await judge(run, ask, signal).catch((err) => {
        if (err instanceof AllowanceSpent) return null;
        throw err;
      });
      if (!answer) break;
      signal.throwIfAborted();
      // The answers are kept before they are acted on, so a second try acts on the same ones.
      verdicts = await once(step, `judged:${i}`, () => answer);
      for (const p of ask) settled.add(`${p.a.id}|${p.b.id}`);
    }
    for (const v of verdicts.pairs) {
      settled.add(`${v.a}|${v.b}`);
      const [a, b] = [allContent.get(v.a), allContent.get(v.b)];
      if (!a || !b) continue;
      // Never on a model's word alone when the figures differ or one denies the other: joined, a dispute is gone for good.
      if (v.verdict === 'same' && sameNumbers(a, b) && !opposed(a, b)) {
        // Both say what the plainer one says. The detail only one gives stays in its quote.
        const wordingOfSecond = saysMore(a, b);
        if (await join(sessionId, v.a, v.b, { wordingOfSecond })) {
          joined += 1;
          if (wordingOfSecond) allContent.set(v.a, b);
          allContent.delete(v.b);
        }
      } else if (v.verdict === 'conflict' && (await setAgainst(sessionId, v.a, v.b))) conflicts += 1;
    }
    pairs = pairs.filter((p) => allContent.has(p.a.id) && allContent.has(p.b.id));
  }

  // Two pages read side by side can record the same tie at once.
  await db.execute(sql`
    DELETE FROM relationship r USING relationship k
    WHERE r.session_id = ${sessionId} AND k.session_id = r.session_id AND k.id < r.id
      AND k.from_entity_id = r.from_entity_id AND k.to_entity_id = r.to_entity_id AND lower(k.relationship_type) = lower(r.relationship_type)
  `);
  const moved = await settleStanding(sessionId, step.round, !!run.recipe.papersOnly);
  await closeLeads(sessionId);

  const [n] = await db
    .select({
      fresh: sql<number>`count(*) filter (where ${facts.round} = ${step.round})::int`,
      agreed: sql<number>`count(*) filter (where ${facts.standing} = 'agreed')::int`,
      disputed: sql<number>`count(*) filter (where ${facts.standing} in ('disputed', 'contradicted'))::int`,
    })
    .from(facts)
    .where(and(eq(facts.sessionId, sessionId), isNull(facts.dismissedAt)));
  return {
    note: n.fresh || moved
      ? `${plural(n.fresh, 'new finding')}; ${n.agreed} backed by more than one publisher, ${n.disputed} in dispute`
      : 'Nothing new to compare',
    result: { fresh: n.fresh, moved, joined, conflicts, agreed: n.agreed, disputed: n.disputed },
  };
};
