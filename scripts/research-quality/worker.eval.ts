/**
 * The worker: the real step engine against a throwaway database, with searches
 * and pages answered from `cases.ts`. Run through `run.mjs`, never by hand.
 *
 * What is stubbed is only what leaves the machine: the model provider, the
 * sources, the page fetch, embeddings, the paid reader and notices. The queue,
 * the page store, every step, the role resolvers and the allowances are real.
 */
import { appendFileSync, existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, it, vi } from 'vitest';
import { eq, sql } from 'drizzle-orm';
import { CASES, urlOf, type Case } from './cases';
import { fingerprint, LIMITS, score, type Event, type Stored } from './score';
import { answer } from './stand-in';

const env = vi.hoisted(() => {
  const url = new URL(process.env.DATABASE_URL ?? 'postgresql://nowhere/none');
  // It empties and fills tables: never anywhere but the database made for it.
  if (url.host !== '127.0.0.1:15435' || url.pathname !== '/research_quality_local') throw new Error(`Refusing to run against ${url.host}${url.pathname}`);
  return {
    out: process.env.QUALITY_OUT!,
    pass: process.env.QUALITY_PASS!,
    real: process.env.QUALITY_REAL === '1',
    cap: Number(process.env.QUALITY_CAP) || Infinity,
    only: (process.env.QUALITY_ONLY ?? '').split(',').filter(Boolean),
    state: { id: '', step: '', capped: false },
  };
});

const logFile = () => join(env.out, `${env.pass}.log.jsonl`);
const events = (): Event[] => (existsSync(logFile()) ? readFileSync(logFile(), 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l)) : []);
const log = (e: Omit<Event, 'case'>) => appendFileSync(logFile(), `${JSON.stringify({ case: env.state.id, ...e })}\n`);
const current = () => CASES.find((c) => c.id === env.state.id)!;

/**
 * In the `kill` pass each question's worker is killed once, outright, at one of
 * four places in turn. Nothing is cleaned up: no finally, no lease given back.
 */
const KILL_AT = ['model', 'fetch', 'search', 'write'] as const;
function maybeKill(at: (typeof KILL_AT)[number]) {
  if (env.pass !== 'kill') return;
  const i = CASES.findIndex((c) => c.id === env.state.id);
  if (KILL_AT[i % KILL_AT.length] !== at) return;
  const mine = events().filter((e) => e.case === env.state.id);
  if (mine.some((e) => e.type === 'kill')) return;
  // Part way: the second model call or fetch, the first search, the first writing call.
  if ((at === 'model' || at === 'fetch') && mine.filter((e) => e.type === at).length < 2) return;
  log({ type: 'kill', text: at });
  process.kill(process.pid, 'SIGKILL');
}

/** Called in place of the provider. Counts, caps, and in the kill pass dies before anything is stored. */
function called(system: string, prompt: string) {
  if (events().filter((e) => e.type === 'model').length >= env.cap) {
    env.state.capped = true;
    throw new Error('The cap on model calls for this quality run is reached.');
  }
  log({ type: 'model', text: system.slice(0, 40), prompt });
  maybeKill('model');
  if (system.startsWith('You write up')) maybeKill('write');
}

vi.mock('$lib/deepdive/ai', async (original) => {
  const real = await original<typeof import('$lib/deepdive/ai')>();
  const stand = async (system: string, user: string) => {
    called(system, user);
    return answer(current(), system, user, { misbehave: env.pass === 'misbehave', tried: (what) => log({ type: 'tried', text: what }) });
  };
  const nothing = async () => {
    throw new Error('Not used by a quality run.');
  };
  return {
    ...real,
    jsonCompletion: env.real
      ? async (system: string, user: string, o?: Parameters<typeof real.jsonCompletion>[2]) => (called(system, user), real.jsonCompletion(system, user, o))
      : stand,
    chatCompletion: env.real ? async (system: string, user: string, o?: Parameters<typeof real.chatCompletion>[2]) => (called(system, user), real.chatCompletion(system, user, o)) : nothing,
    streamCompletion: env.real ? async (system: string, user: string, o: Parameters<typeof real.streamCompletion>[2]) => (called(system, user), real.streamCompletion(system, user, o)) : nothing,
    groundedCompletion: nothing,
    generateEmbedding: nothing,
    generateEmbeddings: nothing,
  };
});
// Without embeddings, `compare` goes by words. The live site has embeddings.
vi.mock('$lib/llm/keys', async (original) => ({ ...(await original<object>()), hasOpenRouter: async () => false }));

vi.mock('$lib/research/sources/registry', async () => {
  const { AllowanceSpent, currentStepSpend } = await import('$lib/context/research-step');
  const adapterFor = (id: string) => ({
    id, label: id, paid: id === 'web', minGapMs: 0,
    search: async (query: string) => {
      if (id === 'web' && !(await currentStepSpend()!.reservePaidSearch())) {
        log({ type: 'paid-refused', text: query });
        throw new AllowanceSpent('paid searches');
      }
      maybeKill('search');
      log({ type: 'search', text: query, paid: id === 'web' });
      if (id === 'web' || id === 'wayback') return [];
      // Any free source holds the question's pages: which shelf a model picks is not what is being measured.
      return current().pages
        .filter((p) => !!p.doubt === (env.state.step === 'challenge'))
        .map((p) => ({ url: urlOf(p), title: p.title, publisher: p.publisher, publishedAt: p.date, summary: current().question, kind: current().kind === 'evidence' ? 'paper' : undefined }));
    },
  });
  return { adapterFor, ADAPTERS: [] };
});

const FILLER = 'This page is kept by volunteers and is checked by them each spring before it is printed again. '.repeat(3);
vi.mock('$lib/server/safe-fetch', () => ({
  CRAWLER_USER_AGENT: 'quality-set',
  guardedPublicFetch: async (url: string) => {
    log({ type: 'fetch', text: url });
    maybeKill('fetch');
    const found = CASES.flatMap((c) => c.pages).find((p) => urlOf(p) === url);
    const html = found
      ? `<html><head><title>${found.title}</title>${found.date ? `<meta property="article:published_time" content="${found.date}">` : ''}</head><body><article><h1>${found.title}</h1>${[FILLER, ...found.paras, FILLER].map((p) => `<p>${p}</p>`).join('\n')}</article></body></html>`
      : '';
    const body = new TextEncoder().encode(html).buffer;
    return { status: found ? 200 : 404, ok: !!found, headers: new Headers({ 'content-type': 'text/html' }), body, finalUrl: url, truncated: false };
  },
}));
vi.mock('$lib/server/ssrf-guard', () => ({ assertPublicUrl: async () => {} }));
vi.mock('$lib/research/robots.server', () => ({ robotsVerdict: async () => 'allowed', waitTurn: async () => {}, holdHost: () => {} }));
vi.mock('$lib/deepdive/tavily', async (original) => ({ ...(await original<object>()), extract: async () => ({ results: [] }) }));
vi.mock('$lib/deepdive/research-search', () => ({ searchResearch: async () => [] }));
vi.mock('$lib/deepdive/graph-commit', () => ({ commitSessionGraph: async () => {} }));
vi.mock('$lib/server/notify', () => ({ notifyOwner: async () => ({ raised: false, reason: 'error' }) }));

const { db } = await import('$lib/db');
const s = await import('$lib/db/schema');
const { claimStep } = await import('$lib/research/queue.server');
const { runStep } = await import('$lib/research/drain.server');
const { HANDLERS } = await import('$lib/research/steps/index.server');
const { tend } = await import('$lib/research/steps/tend.server');
const { startRun } = await import('$lib/research/runs.server');

/** A file of the owner's, as the file index would have left it. */
async function privateFile(c: Case): Promise<string> {
  const id = `quality-${c.id}`;
  const [had] = await db.select({ id: s.workflowFiles.id }).from(s.workflowFiles).where(eq(s.workflowFiles.id, id));
  if (had) return id;
  const text = `Notes kept at home. ${c.private!.sentence} Nothing else is decided yet.`;
  await db.insert(s.workflowFiles).values({ id, name: c.private!.name, mimeType: 'text/plain', sizeBytes: text.length, diskPath: '/nonexistent' });
  await db.insert(s.fileEmbeddings).values({
    fileId: id, contentHash: 'quality', chunkOrd: 0, source: c.private!.name, modality: 'text', text, charStart: 0, charEnd: text.length,
    embeddingModel: 'none', embeddingDim: 1536, embedding: Array.from({ length: 1536 }, (_, i) => (i ? 0 : 1)),
  });
  return id;
}

async function stored(id: string): Promise<Stored> {
  const [run] = await db.select().from(s.researchSessions).where(eq(s.researchSessions.id, id));
  const rows = await db
    .select({ source: s.sources, text: s.researchDocuments.text })
    .from(s.sources)
    .leftJoin(s.researchDocuments, eq(s.researchDocuments.id, s.sources.documentId))
    .where(eq(s.sources.sessionId, id));
  return {
    status: run.status,
    error: run.errorMessage,
    report: run.report as Stored['report'],
    facts: (await db.select().from(s.facts).where(eq(s.facts.sessionId, id))).map((f) => ({ id: f.id, content: f.content, standing: f.standing, agree: f.sourceAgreement })),
    evidence: await db.select().from(s.factEvidence).where(eq(s.factEvidence.sessionId, id)),
    sources: rows.map((r) => ({ id: r.source.id, number: r.source.number, url: r.source.url, readState: r.source.readState, text: r.text })),
  };
}

/** One question to its end, by the queue's own claim and the drain's own `runStep`. One lane, so that two passes take the same order. */
async function work(c: Case): Promise<string> {
  const [had] = await db.select({ id: s.researchSessions.id }).from(s.researchSessions).where(eq(s.researchSessions.topic, c.question));
  const id = had?.id ?? (await startRun({
    topic: c.question, kind: c.kind, limits: LIMITS, driveFileIds: c.private ? [await privateFile(c)] : [],
  })).id;
  const worker = `quality-${process.pid}`;
  for (let i = 0; i < 300 && !env.state.capped; i += 1) {
    const step = await claimStep(worker);
    if (step) {
      env.state.step = step.kind;
      await runStep(step, worker, HANDLERS[step.kind as keyof typeof HANDLERS]);
      continue;
    }
    await tend();
    // A step waiting out its back-off: let that time have passed.
    const early = await db.execute(sql`UPDATE research_step SET run_after = now() WHERE status = 'queued' AND run_after > now() AND run_after < now() + interval '10 minutes' RETURNING id`);
    const due = await db.execute(sql`SELECT 1 FROM research_step WHERE session_id = ${id} AND status = 'queued' AND run_after <= now() LIMIT 1`);
    if (!early.rows.length && !due.rows.length) break;
  }
  return id;
}

it('works the set', async () => {
  // Nothing may leave the machine while the model is a script.
  if (!env.real) vi.stubGlobal('fetch', async (url: unknown) => { throw new Error(`A quality run tried to reach ${String(url)}`); });
  // What a killed worker left in hand: stands for the four minutes its lease would take to run out.
  await db.execute(sql`UPDATE research_step SET lease_until = now() - interval '1 second' WHERE status = 'running'`);
  for (const c of CASES) {
    if (env.only.length && !env.only.includes(c.id)) continue;
    const file = join(env.out, `${env.pass}.${c.id}.json`);
    if (existsSync(file)) continue;
    env.state.id = c.id;
    const run = await stored(await work(c));
    // Cut off by the cap: half a run is not a score.
    if (env.state.capped) break;
    const mine = events().filter((e) => e.case === c.id);
    const tried = mine.filter((e) => e.type === 'tried').map((e) => e.text!);
    writeFileSync(file, JSON.stringify({
      id: c.id, kind: c.kind, tests: c.tests,
      score: score(c, run, mine),
      fingerprint: fingerprint(run),
      killed: mine.find((e) => e.type === 'kill')?.text ?? null,
      tried,
      searches: mine.filter((e) => e.type === 'search').map((e) => e.text),
      findings: run.facts.map((f) => f.content),
      summary: run.report?.executive_summary ?? null,
      answer: run.report?.answer ?? null,
      error: run.error,
    }, null, 1));
  }
  expect(true).toBe(true);
});
