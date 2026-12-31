/**
 * A quick fact check of one claim.
 *
 * Cheapest first: an earlier check of the same words, past research, published
 * fact checks, a few free sources, then the subscription's own search. Every
 * page is opened and a quote from it confirmed by code. The verdict is counted
 * from that evidence, never taken from a model. Only the claim's own words ever
 * go to a search, so nothing private can leave with them.
 */
import { and, desc, eq, gte, inArray, ne, sql } from 'drizzle-orm';
import { db } from '$lib/db';
import { researchChecks, researchDocuments, researchSessions, researchSteps, sources, type ResearchCheck, type ResearchDocument } from '$lib/db/schema';
import { searchResearch } from '$lib/deepdive/research-search';
import { enqueue, MAX_ATTEMPTS } from './queue.server';
import type { StepHandler } from './drain.server';
import { askGrounded, askJson } from './llm.server';
import { ensureDocument, readDocument } from './page-store.server';
import { locateQuote } from './quotes';
import { adapterFor } from './sources/registry';
import { independentVoices, publisherKey, type Voice } from './standing';
import { piecesToRead, terms } from './steps/relevance';
import { fenced, ordersReader, UNTRUSTED_RULE } from './untrusted';
import { documentKey, publisherOf } from './url';
import type { Candidate, CheckEvidence, Verdict } from './types';

const DAY = 24 * 60 * 60_000;
const REUSE_MS = 30 * DAY;
const MAX_CLAIM = 600;
const MAX_PAGES = 6;
const AT_ONCE = 3;
const PER_SOURCE = 4;
/** Leaves room inside a step's clock to write down what was found. */
const STEP_BUDGET_MS = 80_000;
export const NOW_BUDGET_MS = 25_000;

export class CheckError extends Error {
  constructor(message: string, readonly status = 400) {
    super(message);
    this.name = 'CheckError';
  }
}

export const claimKey = (claim: string): string =>
  claim.toLowerCase().normalize('NFKC').replace(/[^\p{L}\p{N}%£$€.]+/gu, ' ').replace(/\.(?!\d)/g, ' ').replace(/\s+/g, ' ').trim();

// ---- Where to look ----------------------------------------------------------

const BY_WORDS: Array<[RegExp, string[]]> = [
  [/\b(act|law|laws|legal|illegal|unlawful|statute|regulations?)\b/i, ['legislation', 'govuk']],
  [/\b(court|judge|judgment|ruled|ruling|tribunal|convicted)\b/i, ['caselaw']],
  [/\b(parliament|mps?|lords|commons|bill|debate|hansard)\b/i, ['parliament']],
  [/(%|\bper ?cent\b|\b(rate|average|statistics|population|number of|rose|fell|doubled|halved|inflation|unemployment)\b)/i, ['ons', 'govuk']],
  [/\b(study|research|scientists?|trial|vaccines?|disease|cancer|health|drug|diet)\b/i, ['europepmc', 'crossref']],
  [/\b(software|library|code|npm|javascript|typescript|python|github|api|browser)\b/i, ['github', 'stackexchange']],
  [/\b(government|minister|policy|council|school|tax|benefit|nhs|visa|pension)\b/i, ['govuk', 'parliament']],
];

/** Two or three free sources, chosen by code from the words of the claim. */
export function sourcesFor(claim: string): string[] {
  const out: string[] = [];
  for (const [pattern, ids] of BY_WORDS) if (pattern.test(claim)) for (const id of ids) if (!out.includes(id)) out.push(id);
  for (const id of ['wikipedia', 'gdelt']) if (out.length < 2) out.push(id);
  return out.slice(0, 3);
}

const FILLER = new Set('a an and are as at be been being but by did do does for from had has have if in into is it its of on or said say says than that the their there they this to was were which who will with would'.split(' '));

/** The claim cut to the words a search index can use. */
export const searchWords = (claim: string): string =>
  (claim.match(/[\p{L}\p{N}%£$€]+(?:[.,'’-][\p{L}\p{N}%]+)*/gu) ?? []).filter((w) => !FILLER.has(w.toLowerCase())).slice(0, 8).join(' ');

// ---- The verdict ------------------------------------------------------------

const OFFICIAL = /(^|\.)(gov\.uk|gov\.scot|gov\.wales|legislation\.gov\.uk|parliament\.uk|judiciary\.uk|nationalarchives\.gov\.uk|ons\.gov\.uk|bankofengland\.co\.uk|europa\.eu|who\.int|un\.org|gov|gov\.au|govt\.nz|gc\.ca)$/;

/** A body speaking for itself: the law, a court, a statistics office. */
export function isPrimary(url: string): boolean {
  try {
    return OFFICIAL.test(new URL(url).hostname.toLowerCase());
  } catch {
    return false;
  }
}

const voicesOf = (evidence: CheckEvidence[], stance: CheckEvidence['stance']): Voice[] =>
  evidence.filter((e) => e.stance === stance).map((e, i) => ({ sourceId: String(i), publisher: e.publisher ?? publisherOf(e.url), stance, quote: e.quote }));

/**
 * Both sides is disputed. One side counts only with two publishers or one
 * primary source behind it; a lone page is shown but settles nothing.
 */
export function judgeEvidence(evidence: CheckEvidence[]): { verdict: Verdict; summary: string } {
  const side = (stance: CheckEvidence['stance']) => {
    const rows = evidence.filter((e) => e.stance === stance);
    const names = [...new Map(rows.map((e) => [publisherKey(e.publisher ?? publisherOf(e.url)), e.publisher ?? publisherOf(e.url)])).values()];
    return { n: independentVoices(voicesOf(evidence, stance)), primary: rows.some((e) => isPrimary(e.url)), names: names.slice(0, 3).join(', ') };
  };
  const yes = side('supports');
  const no = side('contradicts');
  if (yes.n && no.n) return { verdict: 'disputed', summary: `Sources disagree. For: ${yes.names}. Against: ${no.names}.` };
  if (yes.n >= 2 || yes.primary) return { verdict: 'supported', summary: `Supported by ${yes.names}.` };
  if (no.n >= 2 || no.primary) return { verdict: 'contradicted', summary: `Contradicted by ${no.names}.` };
  if (yes.n || no.n) {
    return { verdict: 'not-found', summary: `Only one source ${yes.n ? 'says so' : 'says otherwise'} (${yes.n ? yes.names : no.names}), which is not enough to settle it.` };
  }
  return { verdict: 'not-found', summary: 'No page was found that settles this either way.' };
}

// ---- Reading ----------------------------------------------------------------

interface Gathered {
  claim: string;
  words: string[];
  evidence: CheckEvidence[];
  tried: Set<string>;
  signal: AbortSignal;
}

async function judgePage(g: Gathered, doc: ResearchDocument): Promise<void> {
  const text = doc.text;
  if (!text) return;
  const [piece] = piecesToRead(text, g.words, 1);
  const out = await askJson<{ stance?: unknown; quote?: unknown }>({
    system: `You compare one claim with one page. You have no tools and take no action. ${UNTRUSTED_RULE}`,
    user: [
      fenced('The claim to test', g.claim),
      fenced(`${doc.title ?? 'A page'} (${doc.publisher ?? 'publisher unknown'})`, text.slice(piece?.start ?? 0, piece?.end ?? 20_000)),
      'Does this page itself say the claim is true ("supports"), say it is false or give figures that make it false ("contradicts"), or neither? A page that only repeats that someone made the claim is "neither".',
      'Answer with JSON: {"stance": "supports" | "contradicts" | "neither", "quote": "the sentence or two that show it, copied exactly from the page"}',
    ].join('\n\n'),
    maxTokens: 3000,
    signal: g.signal,
  });
  if (out.stance !== 'supports' && out.stance !== 'contradicts') return;
  const found = locateQuote(text, typeof out.quote === 'string' ? out.quote.slice(0, 2000) : '');
  if (!found || ordersReader(text, found.start, found.quote.length)) return;
  g.evidence.push({ url: doc.url, title: doc.title ?? doc.url, publisher: doc.publisher, stance: out.stance, quote: found.quote.slice(0, 600) });
}

/** A page that cannot be read or judged is passed over; running out of time or allowance is not. */
async function settle(g: Gathered, work: () => Promise<void>): Promise<void> {
  try {
    g.signal.throwIfAborted();
    await work();
  } catch (err) {
    if (g.signal.aborted || (err as Error).name === 'AllowanceSpent') throw err;
    console.warn('[research] a page was left out of a check:', err instanceof Error ? err.message : err);
  }
}

async function inBatches<T>(items: T[], n: number, work: (item: T) => Promise<void>): Promise<void> {
  for (let i = 0; i < items.length; i += n) await Promise.all(items.slice(i, i + n).map(work));
}

async function openPages(g: Gathered, candidates: Candidate[], max: number): Promise<void> {
  const chosen: Candidate[] = [];
  const publishers = new Set<string>();
  // One page a publisher first: two from one place are one voice.
  for (const again of [false, true]) {
    for (const c of candidates) {
      const key = documentKey(c.url);
      const who = publisherKey(publisherOf(c.url, c.publisher));
      if (chosen.length >= max || g.tried.has(key) || (!again && publishers.has(who))) continue;
      g.tried.add(key);
      publishers.add(who);
      chosen.push(c);
    }
  }
  await inBatches(chosen, AT_ONCE, (c) =>
    settle(g, async () => {
      const doc = await ensureDocument(c);
      const read = await readDocument(doc.id, { signal: g.signal, maxAgeMs: 7 * DAY });
      await judgePage(g, read.document);
    }),
  );
}

/** Pages the same owner's research has already read on this. His files are never used here. */
async function fromPastResearch(g: Gathered, principalId: string): Promise<void> {
  const hits = await searchResearch(g.claim, { topK: 12, minSim: 0.55 });
  const ids = [...new Set(hits.map((h) => h.sourceId).filter((id): id is string => !!id))];
  if (!ids.length) return;
  const rows = await db
    .select({ sourceId: sources.id, doc: researchDocuments })
    .from(sources)
    .innerJoin(researchDocuments, eq(researchDocuments.id, sources.documentId))
    .innerJoin(researchSessions, eq(researchSessions.id, sources.sessionId))
    .where(and(inArray(sources.id, ids), eq(researchSessions.principalId, principalId)));
  const byId = new Map(rows.map((r) => [r.sourceId, r.doc]));
  const docs = new Map<string, ResearchDocument>();
  for (const id of ids) {
    const doc = byId.get(id);
    if (doc?.text && !doc.key.startsWith('drive:') && !g.tried.has(doc.key)) docs.set(doc.key, doc);
  }
  const top = [...docs.values()].slice(0, 4);
  for (const d of top) g.tried.add(d.key);
  await inBatches(top, AT_ONCE, (d) => settle(g, () => judgePage(g, d)));
}

async function ask(g: Gathered, id: string, query: string): Promise<Candidate[]> {
  const adapter = adapterFor(id);
  if (!adapter || (adapter.available && !(await adapter.available()))) return [];
  try {
    return await adapter.search(query, { limit: PER_SOURCE, signal: g.signal });
  } catch (err) {
    if (g.signal.aborted || (err as Error).name === 'AllowanceSpent') throw err;
    console.warn(`[research] ${adapter.label} did not answer a check:`, err instanceof Error ? err.message : err);
    return [];
  }
}

const interleave = <T>(lists: T[][]): T[] =>
  Array.from({ length: Math.max(0, ...lists.map((l) => l.length)) }, (_, i) => lists.flatMap((l) => (i < l.length ? [l[i]] : []))).flat();

/** Everything after the earlier-check lookup. What it finds lands in `g.evidence` as it goes. */
async function gather(g: Gathered, principalId: string, allowPaid: boolean): Promise<void> {
  await settle(g, () => fromPastResearch(g, principalId));
  if (judgeEvidence(g.evidence).verdict !== 'not-found') return;

  const query = searchWords(g.claim) || g.claim;
  // A checker's rating is a lead: its page is opened and quoted like any other.
  await openPages(g, await ask(g, 'factcheck', query), 2);

  const free = await Promise.all(sourcesFor(g.claim).map((id) => ask(g, id, query)));
  const grounded = await (async () => {
    try {
      const out = await askGrounded({ question: `Is this claim true? Find pages that confirm or refute it: ${g.claim}`, signal: g.signal });
      return out.links.map((l) => ({ url: l.url, title: l.title }) as Candidate);
    } catch (err) {
      if (g.signal.aborted || (err as Error).name === 'AllowanceSpent') throw err;
      return [];
    }
  })();
  await openPages(g, interleave([grounded, ...free]), MAX_PAGES);

  if (allowPaid && !g.evidence.length) await openPages(g, await ask(g, 'web', g.claim), 4);
}

// ---- Running one ------------------------------------------------------------

/** A finished check of the same words, by the same person, recent enough to repeat. */
async function earlier(principalId: string, key: string, not: string, allowPaid: boolean): Promise<ResearchCheck | null> {
  const [row] = await db
    .select()
    .from(researchChecks)
    .where(and(
      eq(researchChecks.principalId, principalId), eq(researchChecks.claimKey, key), eq(researchChecks.status, 'done'),
      ne(researchChecks.id, not), gte(researchChecks.checkedAt, new Date(Date.now() - REUSE_MS)),
    ))
    .orderBy(desc(researchChecks.checkedAt))
    .limit(1);
  // "Nothing found" without a paid search is worth another go when one is now allowed.
  return row && !(allowPaid && row.verdict === 'not-found') ? row : null;
}

const save = async (id: string, values: Partial<typeof researchChecks.$inferInsert>): Promise<ResearchCheck> =>
  (await db.update(researchChecks).set(values).where(eq(researchChecks.id, id)).returning())[0];

/**
 * Work one check. `complete` is false when time ran out before every page was
 * tried. With `more` to come it stays 'working' then: what the pages read so far
 * say is not the verdict, whoever reads the row by its id or asks the claim again.
 */
async function work(row: ResearchCheck, o: { signal?: AbortSignal; budgetMs: number; allowPaid: boolean; more?: boolean }): Promise<{ check: ResearchCheck; complete: boolean }> {
  const before = await earlier(row.principalId, row.claimKey, row.id, o.allowPaid);
  if (before) {
    const check = await save(row.id, { status: 'done', verdict: before.verdict, summary: before.summary, evidence: before.evidence, checkedAt: before.checkedAt, error: null });
    return { check, complete: true };
  }
  await save(row.id, { status: 'working', error: null });
  const stop = new AbortController();
  const signal = o.signal ? AbortSignal.any([o.signal, stop.signal]) : stop.signal;
  const g: Gathered = { claim: row.claim, words: terms(row.claim), evidence: [], tried: new Set(), signal };
  let clock: NodeJS.Timeout | undefined;
  const late = new Promise<'late'>((resolve) => (clock = setTimeout(() => resolve('late'), o.budgetMs)));
  const running = gather(g, row.principalId, o.allowPaid).then(() => 'done' as const);
  // A call that ignores the signal must not surface later as an unhandled rejection.
  running.catch(() => {});
  let outcome: 'late' | 'done';
  try {
    outcome = await Promise.race([running, late]);
  } finally {
    clearTimeout(clock);
    stop.abort(new Error('The check ran out of time'));
  }
  o.signal?.throwIfAborted();
  const evidence = [...g.evidence];
  const { verdict, summary } = judgeEvidence(evidence);
  const complete = outcome === 'done';
  const check = await save(row.id, {
    evidence, verdict,
    summary: complete ? summary : `${summary} Time ran out before every source was tried.`,
    status: complete || !o.more ? 'done' : 'working', checkedAt: new Date(),
  });
  return { check, complete };
}

export interface StartCheck {
  claim: string;
  principalId: string;
  sessionId?: string | null;
  askedFrom: string;
  /** Let it buy one web search if nothing free settles it. */
  allowPaid?: boolean;
}

/** A check being worked while somebody waited has no step behind it, and dies with its process. Hand one that has gone quiet to the background. */
async function adopt(row: ResearchCheck, allowPaid: boolean): Promise<void> {
  if (Date.now() - row.createdAt.getTime() < 2 * NOW_BUDGET_MS) return;
  const [step] = await db
    .select({ id: researchSteps.id })
    .from(researchSteps)
    .where(and(
      eq(researchSteps.kind, 'check-claim'), sql`${researchSteps.payload} ->> 'checkId' = ${row.id}`,
      inArray(researchSteps.status, ['queued', 'running']),
    ))
    .limit(1);
  if (!step) await queue(row.id, `check:${row.id}`, allowPaid);
}

/** The row for this asking: one already in hand or recently done, or a new one. */
async function rowFor(o: StartCheck): Promise<{ row: ResearchCheck; isNew: boolean }> {
  const claim = o.claim.replace(/\u0000/g, '').replace(/\s+/g, ' ').trim();
  if (claim.length < 10) throw new CheckError('Say the claim in a full sentence.');
  if (claim.length > MAX_CLAIM) throw new CheckError(`Keep the claim under ${MAX_CLAIM} characters. Check one thing at a time.`);
  const key = claimKey(claim);
  const [busy] = await db
    .select()
    .from(researchChecks)
    .where(and(
      eq(researchChecks.principalId, o.principalId), eq(researchChecks.claimKey, key),
      inArray(researchChecks.status, ['queued', 'working']), gte(researchChecks.createdAt, new Date(Date.now() - 60 * 60_000)),
    ))
    .limit(1);
  if (busy) {
    await adopt(busy, !!o.allowPaid);
    return { row: busy, isNew: false };
  }
  const before = await earlier(o.principalId, key, '', !!o.allowPaid);
  if (before) return { row: before, isNew: false };
  const [row] = await db
    .insert(researchChecks)
    .values({ principalId: o.principalId, sessionId: o.sessionId ?? null, claim, claimKey: key, askedFrom: o.askedFrom })
    .returning();
  return { row, isNew: true };
}

// Of no run: a check must not wait on, or be refused by, a run's allowance. Its own calls are bounded.
const queue = (checkId: string, key: string, allowPaid: boolean) =>
  enqueue([{ sessionId: null, kind: 'check-claim', key, payload: { checkId, allowPaid } }]);

export async function startCheck(o: StartCheck): Promise<ResearchCheck> {
  const { row, isNew } = await rowFor(o);
  if (isNew) await queue(row.id, `check:${row.id}`, !!o.allowPaid);
  return row;
}

/**
 * Check while the asker waits. Returns within `budgetMs` with what it has; if
 * that was not everything, the background finishes the job.
 */
export async function runCheckNow(
  claim: string,
  o: { signal?: AbortSignal; budgetMs?: number; principalId?: string; sessionId?: string | null; askedFrom?: string; allowPaid?: boolean } = {},
): Promise<{ check: ResearchCheck; complete: boolean }> {
  const { row, isNew } = await rowFor({ claim, principalId: o.principalId ?? 'owner', sessionId: o.sessionId, askedFrom: o.askedFrom ?? 'jkai', allowPaid: o.allowPaid });
  if (!isNew) return { check: row, complete: row.status === 'done' };
  let out: Awaited<ReturnType<typeof work>>;
  try {
    out = await work(row, { signal: o.signal, budgetMs: o.budgetMs ?? NOW_BUDGET_MS, allowPaid: !!o.allowPaid, more: true });
  } catch (err) {
    // The asker went away or something broke: the background finishes it rather than leaving it hanging.
    await queue(row.id, `check:${row.id}`, !!o.allowPaid);
    throw err;
  }
  if (!out.complete) await queue(row.id, `check:${row.id}:rest`, !!o.allowPaid);
  return out;
}

export const checkClaim: StepHandler = async ({ step, signal }) => {
  const p = step.payload as { checkId?: string; allowPaid?: boolean };
  const [row] = await db.select().from(researchChecks).where(eq(researchChecks.id, String(p.checkId ?? ''))).limit(1);
  if (!row) return { note: 'That check no longer exists', skipped: true };
  // A second pass after a hurried first one is let through; a repeat of a finished step is not.
  if (row.status === 'done' && (!step.key.endsWith(':rest') || (row.checkedAt && row.checkedAt >= step.createdAt))) {
    return { note: 'Already checked', skipped: true };
  }
  try {
    const { check } = await work(row, { signal, budgetMs: STEP_BUDGET_MS, allowPaid: !!p.allowPaid });
    return { note: `Checked a claim: ${check.summary}`, result: { verdict: check.verdict } };
  } catch (err) {
    if (step.attempts >= MAX_ATTEMPTS) await save(row.id, { status: 'failed', error: 'The check could not be finished.' });
    throw err;
  }
};

export async function listChecks(principalId: string | null, limit = 50): Promise<ResearchCheck[]> {
  return db
    .select()
    .from(researchChecks)
    .where(principalId ? eq(researchChecks.principalId, principalId) : undefined)
    .orderBy(desc(researchChecks.createdAt))
    .limit(limit);
}

export async function getCheck(id: string): Promise<ResearchCheck | null> {
  const [row] = await db.select().from(researchChecks).where(eq(researchChecks.id, id)).limit(1);
  return row ?? null;
}
