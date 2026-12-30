import { register } from '../registry-internal';
import { db } from '$lib/db';
import { researchSessions, sources, type ResearchSession } from '$lib/db/schema';
import { asc, desc, eq } from 'drizzle-orm';
import { addLinks, controlRun, startRun, RunError } from '$lib/research/runs.server';
import { runView } from '$lib/research/view.server';
import { RESEARCH_KINDS } from '$lib/research/types';
import { searchResearch } from '$lib/deepdive/research-search';
import { withCited } from '$lib/deepdive/cited';
import { coerceDepth, depthPreset, RESEARCH_DEPTHS } from '$lib/deepdive/depth';
import { coerceScope } from '$lib/deepdive/scope';
import { withActivity } from '$lib/context/activity';

// ==========================================
// Existing Tools (moved)
// ==========================================

/** When a run may be started, said the same way by everything that starts one. */
const ASK_FIRST =
  'Start one only when the user has asked for research: it spends search and model allowance.';

/**
 * A short run. A budgeted depth finishes inside the caller's patience, so the
 * ANSWER comes back rather than an id to poll for.
 */
async function runShort(values: typeof researchSessions.$inferInsert) {
  const { runResearchSync } = await import('$lib/deepdive/worker');
  const [session] = await db.insert(researchSessions).values(values).returning();
  const finished = await runResearchSync(session.id);
  const report = finished.report as { executive_summary?: string } | null;
  // Stored one at a time, in the order they were numbered.
  const pages = await db
    .select({ title: sources.title, url: sources.url })
    .from(sources)
    .where(eq(sources.sessionId, session.id))
    .orderBy(asc(sources.fetchedAt));
  return {
    success: finished.status === 'complete',
    data: {
      id: finished.id,
      depth: finished.depth,
      status: finished.status,
      durationMs: finished.durationMs,
      answer: withCited(report?.executive_summary ?? '', pages),
      error: finished.errorMessage ?? undefined,
    },
  };
}

/** A run worked step by step in the background. The row comes back at once. */
async function runLong(o: Parameters<typeof startRun>[0]): Promise<{ success: boolean; data?: ResearchSession; error?: string }> {
  try {
    return { success: true, data: await startRun(o) };
  } catch (err) {
    if (err instanceof RunError) return { success: false, error: err.message };
    throw err;
  }
}

const strings = (value: unknown): string[] =>
  Array.isArray(value) ? value.filter((v): v is string => typeof v === 'string' && !!v.trim()) : [];

register({
  name: 'research_start',
  effect: 'mutate',
  confirm: 'never',
  description:
    'Start research on a question. ' + ASK_FIRST + ' `depth` picks how much work to do: ' +
    "'instant' answers from model knowledge with no sources (seconds); " +
    "'scan' is one round of web search with citations (under 90s); " +
    "'brief' adds extracted facts and entities (under 2 minutes); " +
    "'investigation' reads the pages, checks findings against their words and works in the background, usually within the hour. " +
    "`mode: 'standing'` keeps looking for days or weeks, until `endsAt`. " +
    '`kind` shapes where it looks and how it answers. `links` are pages to read first.',
  parameters: {
    type: 'object',
    properties: {
      topic: { type: 'string', description: 'The question or subject' },
      goals: { type: 'array', items: { type: 'string' }, description: 'Specific research goals' },
      depth: {
        type: 'string',
        enum: [...RESEARCH_DEPTHS],
        description: 'How much research to do. Defaults to brief.',
      },
      kind: { type: 'string', enum: [...RESEARCH_KINDS], description: 'The type of research. Defaults to knowledge.' },
      mode: {
        type: 'string',
        enum: ['once', 'standing'],
        description: "'standing' keeps looking on a schedule; it always runs as an investigation.",
      },
      links: { type: 'array', items: { type: 'string' }, description: 'Web addresses to read first.' },
      cadenceHours: { type: 'number', description: 'Standing only: hours between rounds (default 24).' },
      endsAt: { type: 'string', description: 'Standing only: ISO date it stops (default 30 days).' },
      scope: {
        type: 'object',
        description:
          "Optional source binding. mode 'open' (anywhere), 'bounded' (prefer these domains), " +
          "'exclusive' (only these domains).",
        properties: {
          mode: { type: 'string', enum: ['open', 'bounded', 'exclusive'] },
          includeDomains: { type: 'array', items: { type: 'string' } },
          excludeDomains: { type: 'array', items: { type: 'string' } },
          seedUrls: { type: 'array', items: { type: 'string' } },
          recency: { type: 'object', properties: { days: { type: 'number' } } },
        },
      },
    },
    required: ['topic'],
  },
  category: 'Deep Dive Research',
  toolset: 'research',
  producesLongRunningTask: { kind: 'research', idPath: 'id', cadenceSeconds: 60 },
  handler: async (args, ctx) => {
    const depth = args.mode === 'standing' ? 'investigation' : coerceDepth(args.depth);
    if (depth === 'investigation') {
      return runLong({
        topic: args.topic as string,
        goals: strings(args.goals),
        kind: args.kind as string | undefined,
        mode: args.mode as string | undefined,
        scope: args.scope,
        links: strings(args.links),
        cadenceHours: args.cadenceHours as number | undefined,
        endsAt: args.endsAt as string | undefined,
        conversationId: ctx?.conversationId,
      });
    }
    const preset = depthPreset(depth);
    const scope = coerceScope(args.scope);
    return runShort({
      topic: args.topic as string,
      goals: strings(args.goals),
      depth,
      kind: (RESEARCH_KINDS as readonly string[]).includes(args.kind as string) ? (args.kind as string) : 'knowledge',
      scope: coerceScope({ ...scope, seedUrls: [...scope.seedUrls, ...strings(args.links)] }),
      budgetMs: preset.budgetMs,
      config: preset.config,
      conversationId: ctx?.conversationId,
    });
  },
});

register({
  name: 'research_status',
  effect: 'read',
  description: 'Check the status and stats of a research session',
  parameters: {
    type: 'object',
    properties: { id: { type: 'string', description: 'Research session ID' } },
    required: ['id'],
  },
  category: 'Deep Dive Research',
  toolset: 'research',
  handler: async (args) => {
    const [session] = await db.select().from(researchSessions).where(eq(researchSessions.id, args.id as string)).limit(1);
    return session ? { success: true, data: session } : { success: false, error: 'Session not found' };
  },
});

register({
  name: 'research_list',
  effect: 'read',
  description:
    'List recent research sessions with topic, status, and stats. ' +
    'Compact by default — returns only the identifying fields (id, topic, status, createdAt) to keep token usage low. ' +
    'Pass verbose:true to return the full rows including heavy columns (goals, config, report, seedContext).',
  parameters: {
    type: 'object',
    properties: {
      verbose: { type: 'boolean', description: 'Set true to return full rows including heavy columns; defaults to compact identifying fields only' },
    },
    required: [],
  },
  category: 'Deep Dive Research',
  toolset: 'research',
  handler: async (args) => {
    const verbose = (args?.verbose as boolean) === true;
    if (verbose) {
      const rows = await db.select().from(researchSessions).orderBy(desc(researchSessions.createdAt)).limit(50);
      return { success: true, data: rows };
    }
    const rows = await db
      .select({
        id: researchSessions.id,
        topic: researchSessions.topic,
        status: researchSessions.status,
        createdAt: researchSessions.createdAt,
      })
      .from(researchSessions)
      .orderBy(desc(researchSessions.createdAt))
      .limit(50);
    return { success: true, data: rows };
  },
});

register({
  name: 'research_get_report',
  effect: 'read',
  description: 'Get the narrative report/findings from a completed research session',
  parameters: {
    type: 'object',
    properties: { id: { type: 'string', description: 'Research session ID' } },
    required: ['id'],
  },
  category: 'Deep Dive Research',
  toolset: 'research',
  handler: async (args) => {
    const [session] = await db.select().from(researchSessions).where(eq(researchSessions.id, args.id as string)).limit(1);
    if (!session) return { success: false, error: 'Session not found' };
    return { success: true, data: { topic: session.topic, status: session.status, report: session.report } };
  },
});

register({
  name: 'research_control',
  effect: 'mutate',
  confirm: 'never',
  description:
    'Stop, pause or resume a research run. The answer says what really happened; report that, not what was asked for.',
  parameters: {
    type: 'object',
    properties: {
      id: { type: 'string', description: 'Research session ID' },
      action: { type: 'string', enum: ['stop', 'pause', 'resume'] },
    },
    required: ['id', 'action'],
  },
  category: 'Deep Dive Research',
  toolset: 'research',
  handler: async (args) => {
    const action = String(args.action ?? '');
    if (action !== 'stop' && action !== 'pause' && action !== 'resume') {
      return { success: false, error: `"${action}" is not something a run can be told. Use stop, pause or resume.` };
    }
    try {
      const answer = await controlRun(String(args.id), action);
      return answer.ok
        ? { success: true, data: { id: args.id, action, status: answer.status, message: answer.message } }
        : { success: false, error: answer.message };
    } catch (err) {
      if (err instanceof RunError) return { success: false, error: err.message };
      throw err;
    }
  },
});

const READ_SOURCES = 30;
const READ_FINDINGS = 25;

register({
  name: 'research_read',
  effect: 'read',
  description:
    'Read one research run: where it is, the answer with [n] citations, the findings and how well each stands, ' +
    'the numbered sources, open questions and what is new. Use this to answer from a run.',
  parameters: {
    type: 'object',
    properties: { id: { type: 'string', description: 'Research session ID' } },
    required: ['id'],
  },
  category: 'Deep Dive Research',
  toolset: 'research',
  handler: async (args) => {
    const [session] = await db.select({ id: researchSessions.id }).from(researchSessions).where(eq(researchSessions.id, String(args.id))).limit(1);
    if (!session) return { success: false, error: 'Session not found' };
    const view = await runView(session.id);
    return {
      success: true,
      data: {
        id: view.id,
        topic: view.topic,
        kind: view.kind,
        status: view.status,
        where: view.sentence,
        doing: view.now ?? undefined,
        problem: view.error ?? undefined,
        answer: (view.report?.answer ?? '').slice(0, 6000),
        openQuestions: view.report?.openQuestions.slice(0, 10) ?? [],
        findings: view.findings
          .filter((f) => !f.dismissed && !f.isCounter)
          .slice(0, READ_FINDINGS)
          .map((f) => ({ text: f.content, standing: f.standing ?? undefined, sources: [...new Set(f.evidence.length ? f.evidence.map((e) => e.number) : [f.number])] })),
        sources: view.sources.slice(0, READ_SOURCES).map((s) => ({ n: s.number, title: s.title, url: s.url })),
        sourceCount: view.counts.sources,
        whatsNew: view.updates.slice(0, 8).map((u) => ({ at: u.at.slice(0, 10), headline: u.headline })),
        href: `/research/${view.id}`,
      },
    };
  },
});

register({
  name: 'research_add_links',
  effect: 'mutate',
  confirm: 'never',
  description:
    'Give an investigation web pages to read. A finished or resting run starts another round. ' +
    'Only pages the user gave or asked to be added.',
  parameters: {
    type: 'object',
    properties: {
      id: { type: 'string', description: 'Research session ID' },
      urls: { type: 'array', items: { type: 'string' }, description: 'Web addresses' },
    },
    required: ['id', 'urls'],
  },
  category: 'Deep Dive Research',
  toolset: 'research',
  handler: async (args) => {
    try {
      return { success: true, data: { id: args.id, ...(await addLinks(String(args.id), strings(args.urls))) } };
    } catch (err) {
      if (err instanceof RunError) return { success: false, error: err.message };
      throw err;
    }
  },
});

// ==========================================
// Inspection Tools
// ==========================================

register({
  name: 'research_inspect',
  effect: 'read',
  description: 'Full view of a research session — topic, goals, status, config, parent session (if branched), report summary, timestamps',
  parameters: {
    type: 'object',
    properties: { id: { type: 'string', description: 'Research session ID' } },
    required: ['id'],
  },
  category: 'Deep Dive Research',
  toolset: 'research',
  handler: async (args) => {
    const [session] = await db.select().from(researchSessions).where(eq(researchSessions.id, args.id as string)).limit(1);
    if (!session) return { success: false, error: 'Session not found' };

    let parentTopic: string | null = null;
    if (session.parentSessionId) {
      const [parent] = await db
        .select({ topic: researchSessions.topic })
        .from(researchSessions)
        .where(eq(researchSessions.id, session.parentSessionId))
        .limit(1);
      parentTopic = parent?.topic ?? null;
    }

    const summary = (session.report as { executive_summary?: string } | null)?.executive_summary ?? '';
    const reportSummary = !summary ? null : summary.length > 500 ? summary.slice(0, 500) + '...' : summary;

    return {
      success: true,
      data: {
        ...session,
        parentTopic,
        reportSummary,
      },
    };
  },
});

// ==========================================
// Capability Tools
// ==========================================

register({
  name: 'research_query',
  effect: 'read',
  description: "Ask a question answered from a research session's findings. Returns the answer and confidence level. If the research lacks sufficient information, suggests follow-up options (branch research or web search).",
  parameters: {
    type: 'object',
    properties: {
      id: { type: 'string', description: 'Research session ID' },
      question: { type: 'string', description: 'Question to answer from the research' },
    },
    required: ['id', 'question'],
  },
  category: 'Deep Dive Research',
  toolset: 'research',
  handler: async (args) => {
    const [session] = await db.select().from(researchSessions).where(eq(researchSessions.id, args.id as string)).limit(1);
    if (!session) return { success: false, error: 'Session not found' };
    if (!session.report) return { success: false, error: 'Session has no report yet — it may still be running' };

    const reportText = typeof session.report === 'string'
      ? session.report
      : JSON.stringify(session.report);

    const { getLLMClient } = await import('$lib/llm/client');
    const { resolveResearchDeepModel } = await import('$lib/server/models/workload-settings');
    const { currentSessionModel } = await import('$lib/context/chat');
    const { client, model } = await getLLMClient(
      currentSessionModel() ?? (await resolveResearchDeepModel()),
    );

    const systemPrompt = `You are answering a question using ONLY the research findings provided below. Do not use any external knowledge.

Research Topic: ${session.topic}
Research Findings:
${reportText}

Instructions:
1. Answer the question using only information from the research above.
2. After your answer, on a new line write exactly one of:
   CONFIDENCE: high — if the research clearly answers this
   CONFIDENCE: low — if the research only partially covers this or you're extrapolating
   CONFIDENCE: none — if the research doesn't contain relevant information
3. If confidence is "low" or "none", on a new line suggest ONE follow-up action:
   SUGGEST: branch "<subtopic>" — to research a specific subtopic in depth
   SUGGEST: web_search "<query>" — for a quick factual lookup`;

    // Tagged `research-deep` — the role resolved just above. These two calls are
    // the TOOL's own synthesis over a finished report, made outside the research
    // worker's own tag, so untagged they recorded as anonymous gateway spend.
    const response = await withActivity('research-deep', () =>
      client.chat.completions.create({
        model,
        messages: [
          { role: 'system', content: systemPrompt },
          { role: 'user', content: args.question as string },
        ],
        temperature: 0.3,
        max_tokens: 1024,
      }),
    );

    const text = response.choices[0]?.message?.content?.trim() || '';

    const confidenceMatch = text.match(/CONFIDENCE:\s*(high|low|none)/i);
    const confidence = confidenceMatch ? confidenceMatch[1].toLowerCase() : 'low';

    const suggestMatch = text.match(/SUGGEST:\s*(branch|web_search)\s+"([^"]+)"/i);
    const suggestions = suggestMatch
      ? [{ type: suggestMatch[1] as 'branch' | 'web_search', description: suggestMatch[2] }]
      : undefined;

    const answer = text
      .replace(/\nCONFIDENCE:.*$/gm, '')
      .replace(/\nSUGGEST:.*$/gm, '')
      .trim();

    return {
      success: true,
      data: {
        answer,
        confident: confidence === 'high',
        confidence,
        suggestions,
      },
    };
  },
});

register({
  name: 'research_branch',
  effect: 'mutate',
  confirm: 'never',
  description:
    "Follow up one part of an existing run as a new run that starts from the parent's answer. " + ASK_FIRST +
    " `depth` defaults to 'brief' (answers in this turn); 'investigation' works in the background.",
  parameters: {
    type: 'object',
    properties: {
      parentId: { type: 'string', description: 'Parent research session ID' },
      subtopic: { type: 'string', description: 'Specific subtopic to research deeper' },
      goals: { type: 'array', items: { type: 'string' }, description: 'Specific goals for the branch' },
      depth: { type: 'string', enum: ['scan', 'brief', 'investigation'] },
    },
    required: ['parentId', 'subtopic'],
  },
  category: 'Deep Dive Research',
  toolset: 'research',
  // A branch is a run of its own, so it gets the same watcher as research_start.
  producesLongRunningTask: { kind: 'research', idPath: 'id', cadenceSeconds: 60 },
  handler: async (args, ctx) => {
    const parentId = args.parentId as string;
    const [parent] = await db.select().from(researchSessions).where(eq(researchSessions.id, parentId)).limit(1);
    if (!parent) return { success: false, error: 'Parent session not found' };

    const found = (parent.report as { executive_summary?: string } | null)?.executive_summary;
    const seedContext = {
      parentTopic: parent.topic,
      parentGoals: parent.goals,
      parentFindings: found ? found.slice(0, 3000) : null,
      instruction: `Focus on: ${args.subtopic}. Do not cover again what the parent research already established.`,
    };
    const asked = strings(args.goals);
    const run = {
      topic: `${args.subtopic} (branched from: ${parent.topic})`.slice(0, 600),
      goals: asked.length ? asked : [`Look further into: ${args.subtopic}`],
      parentSessionId: parentId,
      seedContext,
      conversationId: ctx?.conversationId,
      principalId: parent.principalId,
    };
    const depth = args.depth === 'investigation' || args.depth === 'scan' ? args.depth : 'brief';
    if (depth === 'investigation') return runLong({ ...run, kind: parent.kind });
    const preset = depthPreset(depth);
    return runShort({ ...run, depth, kind: parent.kind, budgetMs: preset.budgetMs, config: preset.config });
  },
});

register({
  name: 'research_extract',
  effect: 'read',
  description: 'Extract findings from a research session into another format: blog_draft, build_prompt, workflow_description, or summary. Optionally focus on a specific area.',
  parameters: {
    type: 'object',
    properties: {
      id: { type: 'string', description: 'Research session ID' },
      format: { type: 'string', description: 'Output format: "blog_draft", "build_prompt", "workflow_description", or "summary"' },
      focus: { type: 'string', description: 'Optional: focus extraction on a specific finding or section' },
    },
    required: ['id', 'format'],
  },
  category: 'Deep Dive Research',
  toolset: 'research',
  handler: async (args) => {
    const [session] = await db.select().from(researchSessions).where(eq(researchSessions.id, args.id as string)).limit(1);
    if (!session) return { success: false, error: 'Session not found' };
    if (!session.report) return { success: false, error: 'Session has no report yet' };

    const reportText = typeof session.report === 'string'
      ? session.report
      : JSON.stringify(session.report);

    const format = args.format as string;
    const focus = args.focus as string | undefined;

    const formatInstructions: Record<string, string> = {
      blog_draft: 'Write a blog post draft based on these research findings. Use an engaging tone, include key insights, and structure with clear headings. Output in markdown.',
      build_prompt: 'Write a clear, detailed prompt for an autonomous AI builder based on these findings. The prompt should describe exactly what to build, what data sources to use, and what the output should look like.',
      workflow_description: 'Write a natural language description of an automation workflow that could be built based on these findings. Describe the trigger, conditions, and actions clearly.',
      summary: 'Write a concise executive summary of the key findings. Focus on actionable insights and clear conclusions. Keep it under 500 words.',
    };

    const instruction = formatInstructions[format];
    if (!instruction) return { success: false, error: `Unknown format: ${format}. Use: blog_draft, build_prompt, workflow_description, or summary` };

    const { getLLMClient } = await import('$lib/llm/client');
    const { resolveResearchDeepModel } = await import('$lib/server/models/workload-settings');
    const { currentSessionModel } = await import('$lib/context/chat');
    const { client, model } = await getLLMClient(
      currentSessionModel() ?? (await resolveResearchDeepModel()),
    );

    const systemPrompt = `Research Topic: ${session.topic}\n\nResearch Findings:\n${reportText}\n\n${instruction}${focus ? `\n\nFocus specifically on: ${focus}` : ''}`;

    const response = await withActivity('research-deep', () =>
      client.chat.completions.create({
        model,
        messages: [
          { role: 'system', content: systemPrompt },
          { role: 'user', content: `Extract the research into ${format} format.` },
        ],
        temperature: 0.5,
        max_tokens: 2048,
      }),
    );

    const content = response.choices[0]?.message?.content?.trim() || '';
    return { success: true, data: { format, content } };
  },
});

register({
  name: 'research_web_search',
  effect: 'read',
  description: 'Quick web search for a fact-check or to fill a knowledge gap — lighter than starting a full research session. Searched through the model provider\'s own web grounding, so it takes 15-30 seconds; returns a short sourced summary and the pages it cited.',
  parameters: {
    type: 'object',
    properties: {
      query: { type: 'string', description: 'Search query' },
      context: { type: 'string', description: 'Optional context to help interpret results (e.g. "related to our research on X")' },
    },
    required: ['query'],
  },
  category: 'Deep Dive Research',
  toolset: 'research',
  // Grounded, not Tavily. This tool was on every jkai chat turn and spent a
  // Tavily credit per call (45 in the 30 days to 2026-10-03). Codex chat turns
  // now search natively instead and are not offered it; this is what is left
  // for everything else, on the same provider grounding the blog tools moved
  // to. The chat model is preferred when it is Codex, because its grounded
  // route costs nothing; otherwise the research-fast model's route.
  handler: async (args) => {
    const query = String(args.query ?? '').trim();
    if (!query) return { success: false, error: 'query is required.' };
    const [{ groundedCompletion }, { groundedRoute }, models] = await Promise.all([
      import('$lib/deepdive/ai'),
      import('$lib/deepdive/grounding'),
      import('$lib/server/models/workload-settings'),
    ]);
    const chat = await models.resolveChatTurnModel();
    const model = chat.provider === 'codex'
      ? (chat.modelId.startsWith('codex/') ? chat.modelId : `codex/${chat.modelId}`)
      : (await models.resolveResearchFastModel()).modelId;
    const context = typeof args.context === 'string' && args.context.trim() ? args.context.trim() : null;
    const { text, citations } = await groundedCompletion(
      'Search the live web before answering. Prefer primary, official and reputable sources. Answer the query in a few sentences, and cite only pages you actually retrieved; never invent a URL.',
      context ? `${query}\n\nContext: ${context}` : query,
      { mode: groundedRoute('fast', model), model, maxTokens: 800 },
    );
    const seen = new Set<string>();
    const results = citations
      .filter((c) => (seen.has(c.url) ? false : (seen.add(c.url), true)))
      .slice(0, 8)
      .map((c, i) => ({ title: c.title?.trim() || safeHost(c.url), url: c.url, score: Math.max(0, 1 - i * 0.05) }));
    return { success: true, data: { query, context, answer: text.trim(), results } };
  },
});

// Tavily, on request only. Chat searches through the model's own grounding;
// this spends a Tavily credit per call, so it lives in its own `tavily` toolset,
// which jkai loads only when John's message names Tavily (the desk offers it as
// a "Search deeper with Tavily" button), and jkai refuses the call otherwise.
register({
  name: 'tavily_search',
  effect: 'read',
  description: 'Tavily web search — ONLY when John explicitly asks for Tavily (or a deeper Tavily search). Spends a Tavily credit per call. For any other web lookup, use your own web search.',
  parameters: {
    type: 'object',
    properties: {
      query: { type: 'string', description: 'Search query' },
      depth: { type: 'string', enum: ['basic', 'advanced'], description: 'advanced costs two credits; use it only if John asked for a thorough search.' },
    },
    required: ['query'],
  },
  category: 'Deep Dive Research',
  toolset: 'tavily',
  handler: async (args) => {
    const query = String(args.query ?? '').trim();
    if (!query) return { success: false, error: 'query is required.' };
    const { search } = await import('$lib/deepdive/web-search');
    // This tool is the one John reaches for by name, so it asks Tavily, not the balancer's choice.
    const results = await search(query, { purpose: 'tool.tavily_search', provider: 'tavily', maxResults: 8, searchDepth: args.depth === 'advanced' ? 'advanced' : 'basic' });
    return {
      success: true,
      data: {
        query,
        searchedWith: results.why,
        results: results.results.map((r) => ({ title: r.title, url: r.url, snippet: r.content.slice(0, 400), score: r.score })),
      },
    };
  },
});

function safeHost(url: string): string {
  try { return new URL(url).hostname; } catch { return url; }
}

register({
  name: 'research_search',
  effect: 'read',
  description:
    'Semantic search across the MATERIALS of ALL deep-dive research sessions at once, ' +
    'searched by meaning (not keywords). Covers BOTH the extracted facts (distilled claims) ' +
    'AND the raw source-material passages the sources contained — so it can surface detail ' +
    'the fact layer never distilled. Use this to ground an answer in what past research ' +
    'actually found, when the user does not name a specific session — e.g. "what has my ' +
    'research turned up about X", "pull anything from my research on Y". Returns ranked ' +
    'passages, each with a `kind` ("fact" = distilled claim, "source" = raw source passage), ' +
    'the source title/url, the research session it came from, and a relevance score. To ask a ' +
    'question of ONE known session use research_query instead. ' +
    'When the user writes "@research" in their message, use this tool.',
  parameters: {
    type: 'object',
    properties: {
      query: { type: 'string', description: 'Natural-language description of what to find across the research materials.' },
      limit: { type: 'number', description: 'Max passages to return (default 8, max 30).' },
      sessionId: { type: 'string', description: 'Optional — restrict the search to a single research session id.' },
    },
    required: ['query'],
  },
  category: 'Deep Dive Research',
  toolset: 'research',
  handler: async (args) => {
    const query = typeof args.query === 'string' ? args.query.trim() : '';
    if (!query) return { success: false, error: 'query is required' };
    const limit = args.limit !== undefined ? Number(args.limit) : undefined;
    const sessionId = typeof args.sessionId === 'string' ? args.sessionId : undefined;
    try {
      // Embeds the query to search the research index. Tagged `embeddings`
      // because that is what it is — the research WORKER tags its own embedding
      // passes `research-deep` as part of a run, but this one is a bare lookup
      // from chat with no run around it, and untagged it recorded as anonymous
      // gateway spend.
      const hits = await withActivity('embeddings', () =>
        searchResearch(query, { topK: limit, sessionId }),
      );
      return {
        success: true,
        data: {
          query,
          count: hits.length,
          hits,
          note: hits.length === 0
            ? 'No embedded research materials matched. Sessions may still be running, or nothing relevant has been gathered yet.'
            : undefined,
        },
      };
    } catch (err) {
      return { success: false, error: `research_search failed: ${err instanceof Error ? err.message : String(err)}` };
    }
  },
});
