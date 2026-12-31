/**
 * The two tiers below `brief`: `instant` and `scan`.
 *
 * `instant` answers from the model's own knowledge with no search at all. Its
 * honesty requirement is the whole point of the tier — an answer with no
 * sources must SAY it has no sources, including that the model's knowledge has
 * a cutoff and may be stale. A confident unsourced answer that looks like a
 * researched one is the failure mode worth designing against.
 *
 * `scan` is the old quick-answer path, ported onto `research_session` so every
 * tier writes to one table and one stream. Behaviour is unchanged in kind:
 * parallel searches, credibility-and-position ranking, one streamed synthesis.
 * What is new is that it honours a research scope and a wall-clock budget.
 */
import { db } from '$lib/db';
import { researchSessions, sources as sourcesTable } from '$lib/db/schema';
import type { ResearchSession } from '$lib/db/schema';
import { eq } from 'drizzle-orm';
import { jsonCompletion, streamCompletion, groundedCompletion } from './ai';
import { coerceGrounding, groundingOption, groundedRoute, isGrounded } from './grounding';
import { recordCitations } from './grounding.server';
import { search } from './web-search';
import { classifyDomain } from './credibility';
import { openSeed } from './private.server';
import { readSeedPages, seedBrief } from './seed';
import { emit, emitLog, emitStats, throwIfStopped, beat } from './worker';
import { coerceScope, scopeToSearchOptions, scopeAdmits, credibilityBonus, describeScope } from './scope';
import { depthPreset, SYNTHESIS_MAX_TOKENS } from './depth';
import { resolveResearchFastModel } from '$lib/server/models/workload-settings';
import type { ResearchBudget } from './budget';
import type { SessionStats, ResearchReport } from './types';

const SEARCH_CEILING_MS = 15_000;
const QUERY_GEN_CEILING_MS = 10_000;

function getDomain(url: string): string {
  try {
    return new URL(url).hostname;
  } catch {
    return '';
  }
}

async function writeSummary(sessionId: string, answer: string): Promise<void> {
  const report: ResearchReport = {
    ranked_facts: [],
    timeline: [],
    clusters: [],
    executive_summary: answer,
    entity_centrality: {},
  };
  await db.update(researchSessions).set({ report }).where(eq(researchSessions.id, sessionId));
  emit(sessionId, { type: 'synthesis', data: { executive_summary: answer } });

  // An empty answer is a failed run, not a quiet one. Without this, an
  // out-of-credit provider (402 on every call) produced sessions that reported
  // `complete` and contained nothing.
  if (!answer.trim()) {
    throw new Error('No answer produced — the model returned nothing.');
  }
}

function streamHandlers(sessionId: string) {
  return {
    onToken: (t: string) => emit(sessionId, { type: 'token', data: { token: t } }),
    onReasoning: (t: string) =>
      emit(sessionId, { type: 'reasoning', data: { token: t, stage: 'synthesis' } }),
  };
}

/** Model knowledge only. No search, no sources, and it says so. */
/** What the model is told when it has no way to look anything up. */
const UNGROUNDED_RULES = `You are answering from your own knowledge. No search has been run and you have no sources.

Rules:
- Answer directly and usefully
- You MUST open with a one-line note that this is unsourced, from training data, and may be out of date
- Flag specifically anything likely to have changed recently, or that you are unsure of
- Never invent citations, URLs, statistics presented as current, or figures you do not actually know
- Say "I don't know" where that is the truthful answer`;

/**
 * And when it does.
 *
 * The "never invent a URL" line is kept and sharpened rather than dropped. With
 * search OFF, Codex answered a question about the current Node.js release with a
 * github.com release URL it had never fetched — a fabricated citation, stated
 * with total confidence. Having real search available makes that MORE tempting,
 * not less, because a plausible URL now sits alongside genuine ones.
 */
const GROUNDED_RULES = `You can search the web, and you should for anything time-sensitive or factual.

Rules:
- Search before answering anything that may have changed since your training data
- Answer directly and usefully, and say when something was last verified
- Cite ONLY pages you actually retrieved in this conversation. Never write a URL from memory, however confident you are that it exists
- Where sources disagree, say so rather than picking one silently
- Say "I don't know" where that is the truthful answer`;

export async function runInstant(
  sessionId: string,
  session: ResearchSession,
  budget: ResearchBudget,
): Promise<void> {
  const preset = depthPreset('instant');
  // Resolve the saved research choice without a hidden provider fallback.
  const model = (await resolveResearchFastModel()).modelId;
  const goals = (session.goals ?? []) as string[];
  const grounding = coerceGrounding(session.grounding);
  const question =
    `**Question:** ${session.topic}` + (goals.length ? `\n**Goals:** ${goals.join('; ')}` : '');

  if (!isGrounded(grounding)) {
    emitLog(sessionId, '\u{1F4AC}', 'Answering from model knowledge — no sources consulted.');

    const { text } = await streamCompletion(UNGROUNDED_RULES, question, {
      model,
      maxTokens: SYNTHESIS_MAX_TOKENS,
      signal: budget.signalFor('synthesis'),
      ...streamHandlers(sessionId),
    });

    await writeSummary(sessionId, text);
    emitStats(sessionId, {
      sourcesFound: 0,
      factsExtracted: 0,
      entitiesIdentified: 0,
      counterfactualsRaised: 0,
    });
    return;
  }

  /**
   * A Codex research model cannot take the `fast` route — that is OpenRouter's
   * web plugin — so it answers on `free`, the Codex bridge's own grounded
   * search. The model the owner chose stays the model that answers.
   *
   * Resolved before anything is emitted because it changes what the reader is
   * waiting for: `free` measures ~25-32s against ~17s, and arrives in chunks
   * rather than word by word. Instant's whole budget is 30s and synthesis may
   * spend all of it, so a rerouted run sits right on the deadline — exactly the
   * exposure anyone choosing `free` here already has, and the reason to pin a
   * fast OpenRouter model on this role if instant answers matter more than
   * keeping the Codex one.
   */
  const route = groundedRoute(grounding, model);
  const option = groundingOption(route);

  emitLog(
    sessionId,
    '\u{1F310}',
    route === 'free'
      ? 'Searching the web on the subscription — the answer arrives in one piece, not word by word.'
      : 'Searching the web while answering.',
  );
  if (route !== grounding) {
    emitLog(
      sessionId,
      'ℹ️',
      `${model} searches through the Codex bridge, so this ran on free grounding rather than the paid OpenRouter plugin — no cash cost, but slower.`,
    );
  }

  const { text, citations } = await groundedCompletion(GROUNDED_RULES, question, {
    mode: route,
    model,
    maxTokens: SYNTHESIS_MAX_TOKENS,
    signal: budget.signalFor('synthesis'),
    onToken: streamHandlers(sessionId).onToken,
  });

  await writeSummary(sessionId, text);

  /**
   * Citations become ordinary source rows, so the dashboard's source list,
   * media flags, credibility badges and "Keep in Drive" all work on an instant
   * run without knowing it never ran a Tavily search. Failing here must not
   * lose the answer that has already been written.
   */
  let stored = 0;
  try {
    ({ stored } = await recordCitations(sessionId, citations));
  } catch (err) {
    console.error('[deepdive] recording instant citations failed:', err);
  }

  emitLog(
    sessionId,
    'ℹ️',
    stored
      ? `Answered from ${stored} source${stored === 1 ? '' : 's'} it read (${option.label.toLowerCase()}).`
      : 'The model searched but cited nothing it read — treat this answer as unsourced.',
  );

  emitStats(sessionId, {
    sourcesFound: stored,
    factsExtracted: 0,
    entitiesIdentified: 0,
    counterfactualsRaised: 0,
  });
}

/** One round of search, cited, synthesised in a single streamed pass. */
export async function runScan(
  sessionId: string,
  session: ResearchSession,
  budget: ResearchBudget,
): Promise<void> {
  const preset = depthPreset('scan');
  const model = (await resolveResearchFastModel()).modelId;
  const scope = coerceScope(session.scope);
  const goals = (session.goals ?? []) as string[];
  const topic = session.topic;
  const background = seedBrief(await openSeed(session));
  const sys =
    `You are a research assistant. The topic is: "${topic}"` +
    (goals.length ? `\nResearch goals: ${goals.join('; ')}` : '') +
    background;

  emitLog(sessionId, '\u{1F50D}', `Scan: ${describeScope(scope)}`);

  const searchOpts = scopeToSearchOptions(scope);
  // Raw-topic search goes out first and runs while the model writes queries.
  const rawSearch = search(topic, {
    purpose: 'research.scan',
    maxResults: 5,
    searchDepth: 'basic',
    ...searchOpts,
    signal: budget.signalFor('gather', SEARCH_CEILING_MS),
  }).catch(() => null);

  // Pages the run was given are read alongside the searching, not after it.
  const seedRead = readSeedPages(scope, budget.signalFor('gather', SEARCH_CEILING_MS));

  let queries: string[] = [];
  try {
    const gen = await jsonCompletion<{ queries: string[] }>(
      sys,
      `Generate 3-5 diverse search queries to cover different angles of this topic. Vary phrasing to minimise result overlap.\n\nRespond with JSON: { "queries": ["query1", ...] }`,
      { model, maxTokens: 1024, signal: budget.signalFor('gather', QUERY_GEN_CEILING_MS) },
    );
    queries = (gen.queries ?? []).filter((q) => typeof q === 'string' && q.trim()).slice(0, 5);
  } catch {
    emitLog(sessionId, 'ℹ️', 'Query generation unavailable — searching the topic directly.');
  }
  beat(sessionId);

  const settled = await Promise.allSettled(
    queries.map((q) =>
      search(q, {
        purpose: 'research.scan',
        maxResults: 5,
        searchDepth: 'basic',
        ...searchOpts,
        signal: budget.signalFor('gather', SEARCH_CEILING_MS),
      }),
    ),
  );
  const raw = await rawSearch;
  throwIfStopped(sessionId);
  beat(sessionId);

  const seen = new Set<string>();
  const ranked: {
    url: string;
    title: string;
    domain: string;
    snippet: string;
    credibilityScore: number;
    credibilityType: string;
    rank: number;
  }[] = [];

  for (const res of [
    ...settled.flatMap((r) => (r.status === 'fulfilled' ? [r.value] : [])),
    ...(raw ? [raw] : []),
  ]) {
    for (let i = 0; i < (res.results?.length ?? 0); i++) {
      const r = res.results[i];
      if (!r?.url || seen.has(r.url)) continue;
      if (!scopeAdmits(scope, r.url)) continue;
      seen.add(r.url);
      const domain = getDomain(r.url);
      const cred = classifyDomain(domain);
      ranked.push({
        url: r.url,
        title: r.title ?? r.url,
        domain,
        snippet: (r.content ?? '').slice(0, 400),
        credibilityScore: cred.score,
        credibilityType: cred.type,
        rank: cred.score * (1 - (i / 10) * 0.3) + credibilityBonus(scope, r.url),
      });
    }
  }
  ranked.sort((a, b) => b.rank - a.rank);
  const seeds = await seedRead;
  for (const url of seeds.unread) emitLog(sessionId, '⚠️', `Could not read the page given: ${url}`);
  // Given pages come first: they are what was asked about.
  const chosen = [
    ...seeds.pages.map((p) => {
      const domain = getDomain(p.url);
      const cred = classifyDomain(domain);
      return { url: p.url, title: p.title, domain, snippet: p.content.slice(0, 1500), credibilityScore: cred.score, credibilityType: cred.type, rank: 0 };
    }),
    ...ranked.filter((r) => !seeds.pages.some((p) => p.url === r.url)),
  ].slice(0, preset.maxSources);

  if (chosen.length === 0) {
    throw new Error(
      scope.mode === 'exclusive'
        ? `No sources matched your scope (${scope.includeDomains.join(', ')}). Widen the scope or remove the domain restriction.`
        : 'No search results found for this topic.',
    );
  }

  const stored = [];
  for (const s of chosen) {
    const [row] = await db
      .insert(sourcesTable)
      .values({
        sessionId,
        url: s.url,
        title: s.title,
        snippet: s.snippet,
        domain: s.domain,
        phase: 1,
        credibilityScore: s.credibilityScore,
        credibilityType: s.credibilityType,
      })
      .returning();
    stored.push(row);
  }

  const stats: SessionStats = {
    sourcesFound: stored.length,
    factsExtracted: 0,
    entitiesIdentified: 0,
    counterfactualsRaised: 0,
  };
  emitStats(sessionId, stats);
  emit(sessionId, {
    type: 'sources',
    data: {
      sources: stored.map((s, i) => ({
        id: s.id,
        url: s.url,
        title: s.title,
        domain: s.domain,
        credibilityScore: s.credibilityScore,
        credibilityType: s.credibilityType,
        citationIndex: i + 1,
      })),
    },
  });
  emitLog(sessionId, '\u{1F4C4}', `${stored.length} sources. Synthesising…`);
  beat(sessionId);

  const citations = stored
    .map((s, i) => `[${i + 1}] ${s.title} (${s.domain})\n${s.snippet ?? ''}`)
    .join('\n\n');

  const { text } = await streamCompletion(
    `You are a research analyst who writes clear, factual, well-sourced answers.\n\nRules:\n- 200-500 words of clear prose\n- inline [N] citations referencing the numbered source list\n- cite at least three different sources\n- note where sources disagree\n- never assert anything the sources do not support\n- markdown formatting where it helps`,
    `**Topic:** ${topic}` +
      (goals.length ? `\n**Goals:** ${goals.join('; ')}` : '') +
      background +
      `\n\n**Sources:**\n${citations}\n\nWrite a synthesised answer with inline [N] citations.`,
    {
      model,
      maxTokens: SYNTHESIS_MAX_TOKENS,
      signal: budget.signalFor('synthesis'),
      ...streamHandlers(sessionId),
    },
  );

  await writeSummary(sessionId, text);
}
