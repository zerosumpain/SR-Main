/**
 * One projection of a run for every client: the page, the board, the phone and
 * jkai. Old and new runs come out in the same shape; an old run has findings but
 * no quotes, and none are made up for it.
 *
 * It reads only. Who may read is decided by the caller, who passes `access` so
 * that private ties and files are left out for anyone but the owner.
 */
import { and, asc, count, desc, eq, ilike, inArray, isNull, like, or, sql, type SQL } from 'drizzle-orm';
import { db } from '$lib/db';
import {
  entities,
  factEvidence,
  facts,
  relationships,
  researchArtefacts,
  researchDocuments,
  researchLeads,
  researchLinks,
  researchSessions,
  researchSteps,
  researchUpdates,
  researchWatches,
  sources,
  workflowFiles,
  type ResearchSession,
} from '$lib/db/schema';
import { driveFileStem, researchFolder, stemOf } from '$lib/deepdive/to-drive';
import { findRunFolder } from './drive.server';
import { OWNER_ACCESS, canRead, readable, type AreaAccess } from '$lib/server/area-predicates';
import { limitsOf } from './queue.server';
import type { ResearchKind, ResearchLimits, RunStatus, StepKind, StepReport } from './types';

const DAY = 24 * 60 * 60_000;
const STALE_MS = 90_000;
const OLD_PHASES = ['phase1', 'phase2', 'phase3', 'post_processing'];
const STATUSES: RunStatus[] = ['draft', 'working', 'resting', 'paused', 'complete', 'partial', 'failed', 'cancelled'];
const LIVE_STORED = ['draft', 'working', 'resting', 'paused', ...OLD_PHASES];

const STEP_WORDS: Record<StepKind, string> = {
  plan: 'Planning what to look for',
  look: 'Searching',
  read: 'Reading pages',
  extract: 'Pulling out findings',
  compare: 'Comparing what the sources say',
  challenge: 'Looking for what disagrees',
  write: 'Writing the answer',
  connect: 'Linking it to other work',
  settle: 'Finishing the round',
  'check-page': 'Checking a watched page',
  make: 'Making something',
  'check-claim': 'Checking a claim',
};

export const viewStatus = (stored: string): RunStatus =>
  OLD_PHASES.includes(stored) ? 'working' : (STATUSES as string[]).includes(stored) ? (stored as RunStatus) : 'failed';

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/** "Tuesday" within the week, "12 November" before that. */
export function sayDay(date: Date, now = new Date()): string {
  const days = Math.abs(now.getTime() - date.getTime()) / DAY;
  return new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Europe/London',
    ...(days < 6 ? { weekday: 'long' } : { day: 'numeric', month: 'long' }),
  }).format(date);
}

export interface SentenceInput {
  status: RunStatus;
  sources: number;
  findings: number;
  newSources: number;
  seenAt: Date | null;
  nextRoundAt?: Date | null;
  /** An old run whose worker has gone quiet. */
  stalled?: boolean;
}

/** Where a run is, as one line of plain words. */
export function statusSentence(s: SentenceInput, now = new Date()): string {
  const have = s.sources
    ? `${plural(s.sources, 'source')}${s.newSources && s.seenAt ? `, ${s.newSources} new since ${sayDay(s.seenAt, now)}` : s.findings ? `, ${plural(s.findings, 'finding')}` : ''}`
    : s.status === 'complete'
      ? 'Answered without sources'
      : 'No sources yet';
  switch (s.status) {
    case 'draft':
      return 'Waiting to start';
    case 'working':
      return s.stalled ? `Stalled: nothing is working on it. ${have}` : `Working: ${have}`;
    case 'resting':
      return `${have}. ${s.nextRoundAt && s.nextRoundAt > now ? `Looks again on ${sayDay(s.nextRoundAt, now)}` : 'Due to look again'}`;
    case 'paused':
      return `Paused. ${have}`;
    case 'partial':
      return `Finished with gaps. ${have}`;
    case 'failed':
      return `Did not finish. ${have}`;
    case 'cancelled':
      return `Stopped early. ${have}`;
    default:
      return have;
  }
}

const iso = (d: Date | null | undefined) => d?.toISOString() ?? null;
const summaryOf = (report: unknown) => (report as { executive_summary?: string } | null)?.executive_summary ?? '';

export interface RunReport {
  summary: string;
  /** Markdown; [n] is a source's number. */
  answer: string;
  sections: Array<{ key: string; title: string; markdown: string }>;
  tables: Array<{ title: string; columns: string[]; rows: string[][] }>;
  disputes: Array<{ headline: string; factIds: string[] }>;
  openQuestions: string[];
  wouldChange: string[];
  cited: { sentences: number; cited: number } | null;
}

export function reportOf(run: Pick<ResearchSession, 'engine' | 'report'>): RunReport | null {
  const raw = run.report as (Partial<StepReport> & { knowledge_gaps?: Array<{ gap?: string }>; clusters?: Array<{ title?: string; summary?: string }> }) | null;
  if (!raw) return null;
  if (run.engine === 'steps') {
    return {
      summary: raw.executive_summary ?? '',
      answer: raw.answer ?? raw.executive_summary ?? '',
      sections: raw.sections ?? [],
      tables: raw.tables ?? [],
      disputes: raw.disputes ?? [],
      openQuestions: raw.open_questions ?? [],
      wouldChange: raw.would_change ?? [],
      cited: raw.cited ?? null,
    };
  }
  return {
    summary: raw.executive_summary ?? '',
    answer: raw.executive_summary ?? '',
    sections: (raw.clusters ?? []).map((c, i) => ({ key: `theme-${i}`, title: c.title ?? 'Theme', markdown: c.summary ?? '' })),
    tables: [],
    disputes: [],
    openQuestions: (raw.knowledge_gaps ?? []).map((g) => g.gap ?? '').filter(Boolean),
    wouldChange: [],
    cited: null,
  };
}

const isStalled = (run: Pick<ResearchSession, 'engine' | 'status' | 'heartbeatAt'>, now: number) =>
  run.engine === 'classic' && OLD_PHASES.includes(run.status) && (!run.heartbeatAt || now - run.heartbeatAt.getTime() > STALE_MS);

export interface ViewSource {
  id: string;
  number: number;
  url: string;
  title: string;
  publisher: string | null;
  kind: string;
  addedBy: string;
  readState: string;
  credibility: { type: string | null; score: number | null };
  publishedAt: string | null;
  fetchedAt: string | null;
  isNew: boolean;
  findings: number;
  watched: boolean;
  hasText: boolean;
  /** The owner only: the file in Drive that is this page, or is a copy of it. Null when there is none now. */
  driveFileId: string | null;
  /** The owner only: there was a file and it has since been deleted. */
  driveGone: boolean;
}

/** The folder a run's files would be in. An older run never stored it: it is named after the question. */
const storedFolder = (run: ResearchSession) => run.driveFolder ?? (run.engine === 'classic' ? researchFolder(run.topic) : null);

/** Which file in Drive each source is, as Drive has it now. */
async function driveFiles(run: ResearchSession, rows: Array<{ id: string; url: string; title: string | null; domain: string | null; driveFileId: string | null }>) {
  const refs = new Map(rows.map((r) => [r.id, r.url.startsWith('drive:') ? r.url.slice(6) : r.driveFileId]));
  const asked = [...new Set([...refs.values()].filter((id): id is string => !!id))];
  const there = new Set(
    asked.length
      ? (await db.select({ id: workflowFiles.id }).from(workflowFiles).where(and(inArray(workflowFiles.id, asked), eq(workflowFiles.principalId, 'owner')))).map((f) => f.id)
      : [],
  );
  // Older runs' copies are known only by their names.
  const named = new Map<string, string>();
  if (run.engine === 'classic' && rows.length) {
    const folder = storedFolder(run)!;
    const stored = await db
      .select({ id: workflowFiles.id, name: workflowFiles.name })
      .from(workflowFiles)
      .where(and(like(workflowFiles.name, `${folder.replace(/[\\%_]/g, '\\$&')}/%`), eq(workflowFiles.principalId, 'owner')));
    for (const f of stored) named.set(stemOf(f.name), f.id);
  }
  return new Map(
    rows.map((r) => {
      const ref = refs.get(r.id);
      const fileId = ref && there.has(ref) ? ref : (named.get(driveFileStem(storedFolder(run) ?? '', r)) ?? null);
      return [r.id, { fileId, gone: !fileId && !!ref }];
    }),
  );
}

/** A run's sources, numbered as its answer cites them. */
export async function runSources(run: ResearchSession, access: AreaAccess = OWNER_ACCESS): Promise<ViewSource[]> {
  const owner = access.level === 'owner';
  const [rows, factCounts, watched] = await Promise.all([
    db
      .select({
        source: sources,
        kind: researchDocuments.kind,
        publisher: researchDocuments.publisher,
        docTitle: researchDocuments.title,
        publishedAt: researchDocuments.publishedAt,
        readAt: researchDocuments.fetchedAt,
        driveFileId: researchDocuments.driveFileId,
        hasText: sql<boolean>`${researchDocuments.text} IS NOT NULL`,
      })
      .from(sources)
      .leftJoin(researchDocuments, eq(researchDocuments.id, sources.documentId))
      .where(eq(sources.sessionId, run.id))
      .orderBy(sql`${sources.number} ASC NULLS LAST`, asc(sources.fetchedAt), asc(sources.id)),
    db.select({ id: facts.sourceId, n: count() }).from(facts).where(eq(facts.sessionId, run.id)).groupBy(facts.sourceId),
    db.select({ id: researchWatches.documentId }).from(researchWatches).where(and(eq(researchWatches.sessionId, run.id), eq(researchWatches.status, 'on'))),
  ]);
  // A finding with several sources is counted once for each that speaks to it.
  const evidence = await db
    .select({ id: factEvidence.sourceId, n: count() })
    .from(factEvidence)
    .where(eq(factEvidence.sessionId, run.id))
    .groupBy(factEvidence.sourceId);
  const found = new Map(factCounts.map((r) => [r.id, Number(r.n)]));
  for (const e of evidence) found.set(e.id, Math.max(found.get(e.id) ?? 0, Number(e.n)));
  const watching = new Set(watched.map((w) => w.id));
  const files = owner
    ? await driveFiles(run, rows.map(({ source, driveFileId }) => ({ id: source.id, url: source.url, title: source.title, domain: source.domain, driveFileId })))
    : null;
  return rows.map(({ source, ...doc }, i) => ({
    id: source.id,
    number: source.number ?? i + 1,
    url: source.url,
    title: source.title || doc.docTitle || source.url,
    publisher: doc.publisher ?? source.domain,
    kind: doc.kind ?? 'page',
    addedBy: source.addedBy,
    // Old runs never tracked this: a source they kept was one they used.
    readState: run.engine === 'steps' ? source.readState : found.has(source.id) ? 'used' : 'found',
    credibility: { type: source.credibilityType, score: source.credibilityScore },
    publishedAt: iso(doc.publishedAt),
    fetchedAt: iso(doc.readAt ?? source.fetchedAt),
    isNew: !!run.seenAt && source.fetchedAt > run.seenAt,
    findings: found.get(source.id) ?? 0,
    watched: !!source.documentId && watching.has(source.documentId),
    hasText: !!doc.hasText,
    driveFileId: files?.get(source.id)?.fileId ?? null,
    driveGone: files?.get(source.id)?.gone ?? false,
  }));
}

export async function runUpdates(run: Pick<ResearchSession, 'id' | 'seenAt'>, since?: Date) {
  const rows = await db
    .select()
    .from(researchUpdates)
    .where(and(eq(researchUpdates.sessionId, run.id), since ? sql`date_trunc('milliseconds', ${researchUpdates.createdAt}) > ${since.toISOString()}::timestamptz` : undefined))
    .orderBy(desc(researchUpdates.createdAt))
    .limit(200);
  return rows.map((u) => ({
    id: u.id,
    kind: u.kind,
    headline: u.headline,
    body: u.body,
    material: u.material,
    at: u.createdAt.toISOString(),
    factIds: (u.factIds ?? []) as string[],
    sourceIds: (u.sourceIds ?? []) as string[],
    isNew: !run.seenAt || u.createdAt > run.seenAt,
  }));
}

async function findingsOf(run: ResearchSession, numbers: Map<string, number>) {
  const [rows, evidence] = await Promise.all([
    db
      .select({
        id: facts.id,
        content: facts.content,
        sourceId: facts.sourceId,
        standing: facts.standing,
        round: facts.round,
        dismissedAt: facts.dismissedAt,
        deskState: facts.deskState,
        isCounter: facts.isCounterfactual,
        eventDate: facts.eventDate,
        confidence: facts.confidence,
      })
      .from(facts)
      .where(eq(facts.sessionId, run.id))
      .orderBy(desc(facts.confidence), asc(facts.discoveredAt)),
    db.select().from(factEvidence).where(eq(factEvidence.sessionId, run.id)).orderBy(asc(factEvidence.createdAt)),
  ]);
  const byFact = new Map<string, Array<{ sourceId: string; number: number | null; stance: string; quote: string }>>();
  for (const e of evidence) {
    const list = byFact.get(e.factId) ?? [];
    list.push({ sourceId: e.sourceId, number: numbers.get(e.sourceId) ?? null, stance: e.stance, quote: e.quote });
    byFact.set(e.factId, list);
  }
  return rows.map((f) => ({
    id: f.id,
    content: f.content,
    standing: f.standing,
    round: f.round,
    dismissed: !!f.dismissedAt || f.deskState === 'archived',
    isCounter: f.isCounter,
    eventDate: iso(f.eventDate),
    sourceId: f.sourceId,
    number: numbers.get(f.sourceId) ?? null,
    evidence: byFact.get(f.id) ?? [],
  }));
}

async function connectionsOf(sessionId: string, access: AreaAccess) {
  const rows = await db
    .select()
    .from(researchLinks)
    .where(and(eq(researchLinks.sessionId, sessionId), isNull(researchLinks.dismissedAt)))
    .orderBy(desc(researchLinks.score));
  const others = rows.filter((r) => r.toKind === 'research').map((r) => r.toRef);
  const visible = new Set(
    others.length
      ? (await db.select({ id: researchSessions.id }).from(researchSessions).where(and(inArray(researchSessions.id, others), readable(researchSessions.principalId, access)))).map((r) => r.id)
      : [],
  );
  // The rest of the site is the owner's: a member sees only ties to runs they may open.
  return rows
    .filter((r) => (r.toKind === 'research' ? visible.has(r.toRef) : access.level === 'owner'))
    .map((r) => ({ id: r.id, toKind: r.toKind, toRef: r.toRef, title: r.title, href: r.href, reason: r.reason, how: r.how }));
}

async function usedOf(sessionId: string) {
  const [row] = await db
    .select({
      paidSearches: sql<number>`coalesce(sum(${researchSteps.paidSearches}), 0)::int`,
      modelCalls: sql<number>`coalesce(sum(${researchSteps.modelCalls}), 0)::int`,
      paidToday: sql<number>`coalesce(sum(${researchSteps.paidSearches}) filter (where ${researchSteps.startedAt} >= date_trunc('day', now())), 0)::int`,
      modelToday: sql<number>`coalesce(sum(${researchSteps.modelCalls}) filter (where ${researchSteps.startedAt} >= date_trunc('day', now())), 0)::int`,
    })
    .from(researchSteps)
    .where(eq(researchSteps.sessionId, sessionId));
  return row;
}

export type RunView = Awaited<ReturnType<typeof viewOf>>;

async function viewOf(run: ResearchSession, access: AreaAccess, since?: Date) {
  const now = new Date();
  const list = await runSources(run, access);
  const numbers = new Map(list.map((s) => [s.id, s.number]));
  const [findings, updates, leads, connections, artefacts, watches, steps, used, parent] = await Promise.all([
    findingsOf(run, numbers),
    runUpdates(run, since),
    db.select().from(researchLeads).where(eq(researchLeads.sessionId, run.id)).orderBy(asc(researchLeads.createdAt)),
    connectionsOf(run.id, access),
    db.select().from(researchArtefacts).where(eq(researchArtefacts.sessionId, run.id)).orderBy(desc(researchArtefacts.createdAt)),
    db
      .select({ watch: researchWatches, title: researchDocuments.title, url: researchDocuments.url })
      .from(researchWatches)
      .innerJoin(researchDocuments, eq(researchDocuments.id, researchWatches.documentId))
      .where(eq(researchWatches.sessionId, run.id))
      .orderBy(desc(researchWatches.createdAt)),
    db
      .select({ kind: researchSteps.kind, status: researchSteps.status, note: researchSteps.note, at: researchSteps.finishedAt, startedAt: researchSteps.startedAt })
      .from(researchSteps)
      .where(and(eq(researchSteps.sessionId, run.id), inArray(researchSteps.status, ['running', 'done', 'failed'])))
      .orderBy(sql`coalesce(${researchSteps.finishedAt}, ${researchSteps.startedAt}) DESC NULLS LAST`)
      .limit(60),
    usedOf(run.id),
    run.parentSessionId
      ? db
          .select({ id: researchSessions.id, topic: researchSessions.topic, principalId: researchSessions.principalId })
          .from(researchSessions)
          .where(eq(researchSessions.id, run.parentSessionId))
          .limit(1)
          .then((r) => r[0] ?? null)
      : null,
  ]);

  const folder = access.level === 'owner' ? await findRunFolder(run.id, storedFolder(run)) : null;
  const status = viewStatus(run.status);
  const kept = findings.filter((f) => !f.dismissed && !f.isCounter);
  const counts = {
    sources: list.length,
    newSources: list.filter((s) => s.isNew).length,
    findings: kept.length,
    counterFindings: findings.filter((f) => !f.dismissed && f.isCounter).length,
    updates: updates.filter((u) => u.isNew).length,
  };
  const current = steps.find((s) => s.status === 'running');
  const end = run.completedAt ?? (status === 'working' || status === 'resting' || status === 'paused' ? now : null);

  return {
    id: run.id,
    topic: run.topic,
    goals: (Array.isArray(run.goals) ? run.goals : []) as string[],
    kind: run.kind as ResearchKind,
    mode: run.mode,
    engine: run.engine,
    depth: run.depth,
    status,
    live: status === 'draft' || status === 'working' || status === 'resting' || status === 'paused',
    sentence: statusSentence({ status, ...counts, seenAt: run.seenAt, nextRoundAt: run.nextRoundAt, stalled: isStalled(run, now.getTime()) }, now),
    now: run.stopRequestedAt && !run.completedAt ? 'Stopping' : status === 'working' && current ? (STEP_WORDS[current.kind as StepKind] ?? null) : null,
    error: run.errorMessage,
    createdAt: run.createdAt.toISOString(),
    completedAt: iso(run.completedAt),
    /** From when the run was made, never from when a page was opened. */
    elapsedMs: run.durationMs ?? (end ? Math.max(0, end.getTime() - run.createdAt.getTime()) : null),
    seenAt: iso(run.seenAt),
    round: run.round,
    nextRoundAt: iso(run.nextRoundAt),
    endsAt: iso(run.endsAt),
    cadenceHours: run.cadenceHours,
    driveFolder: folder,
    /** Pages were kept, and neither the folder nor its note is there now. */
    driveFolderGone: !folder && list.some((s) => s.driveGone && !s.url.startsWith('drive:')),
    conversationId: access.level === 'owner' ? run.conversationId : null,
    parent: parent && canRead(parent.principalId, access) ? { id: parent.id, topic: parent.topic } : null,
    report: reportOf(run),
    counts,
    updates,
    sources: list,
    findings,
    leads: leads.map((l) => ({ id: l.id, query: l.query, parentId: l.parentId, depth: l.depth, status: l.status, origin: l.origin, originDetail: l.originDetail, reason: l.reason, score: l.score })),
    connections,
    artefacts: artefacts.map((a) => ({
      id: a.id,
      kind: a.kind,
      title: a.title,
      status: a.status,
      href: a.href,
      error: a.error,
      stale: a.staleAt ? (a.staleReason ?? 'Something it used has changed.') : null,
      createdAt: a.createdAt.toISOString(),
    })),
    watches: watches.map(({ watch: w, title, url }) => ({
      id: w.id,
      documentId: w.documentId,
      title: title || url,
      url,
      status: w.status,
      everyHours: w.everyHours,
      important: w.important,
      lastCheckedAt: iso(w.lastCheckedAt),
      lastChangedAt: iso(w.lastChangedAt),
      nextCheckAt: iso(w.nextCheckAt),
      error: w.lastError,
    })),
    limits: (run.engine === 'steps' ? limitsOf(run) : null) as ResearchLimits | null,
    used: { ...used, documents: list.length, rounds: run.round },
    steps: steps.filter((s) => s.note).map((s) => ({ kind: s.kind, status: s.status, note: s.note!, at: iso(s.at) })),
  };
}

export class RunMissing extends Error {}

export async function runView(id: string, o: { access?: AreaAccess; since?: Date } = {}): Promise<RunView> {
  const [run] = await db.select().from(researchSessions).where(eq(researchSessions.id, id)).limit(1);
  if (!run) throw new RunMissing('That research run no longer exists.');
  return viewOf(run, o.access ?? OWNER_ACCESS, o.since);
}

/** The owner has opened it: what arrives from now is new. */
export async function markSeen(id: string): Promise<void> {
  await db.update(researchSessions).set({ seenAt: new Date() }).where(eq(researchSessions.id, id));
}

/** One source: what is known of it, the words quoted from it, and (if asked) the stored text. */
export async function sourceView(sessionId: string, sourceId: string, o: { withText: boolean }) {
  const [row] = await db
    .select({ source: sources, document: researchDocuments })
    .from(sources)
    .leftJoin(researchDocuments, eq(researchDocuments.id, sources.documentId))
    .where(and(eq(sources.id, sourceId), eq(sources.sessionId, sessionId)))
    .limit(1);
  if (!row) return null;
  const quotes = await db
    .select({ factId: facts.id, finding: facts.content, stance: factEvidence.stance, quote: factEvidence.quote, start: factEvidence.charStart })
    .from(factEvidence)
    .innerJoin(facts, eq(facts.id, factEvidence.factId))
    .where(and(eq(factEvidence.sourceId, sourceId), isNull(facts.dismissedAt)))
    .orderBy(asc(factEvidence.charStart));
  const { source, document } = row;
  return {
    id: source.id,
    number: source.number,
    url: source.url,
    title: source.title || document?.title || source.url,
    publisher: document?.publisher ?? source.domain,
    author: document?.author ?? null,
    publishedAt: iso(document?.publishedAt),
    fetchedAt: iso(document?.fetchedAt ?? source.fetchedAt),
    fetchState: document?.fetchState ?? null,
    snippet: source.snippet,
    text: o.withText ? (document?.text ?? null) : null,
    quotes,
  };
}

export interface RunCard {
  id: string;
  topic: string;
  kind: ResearchKind;
  mode: string;
  engine: string;
  depth: string;
  status: RunStatus;
  live: boolean;
  sentence: string;
  summary: string;
  createdAt: string;
  completedAt: string | null;
  durationMs: number | null;
  /** Updates since it was last opened. */
  newCount: number;
  sources: number;
  findings: number;
  href: string;
}

const cardColumns = {
  id: researchSessions.id,
  topic: researchSessions.topic,
  kind: researchSessions.kind,
  mode: researchSessions.mode,
  engine: researchSessions.engine,
  depth: researchSessions.depth,
  status: researchSessions.status,
  summary: sql<string | null>`left(${researchSessions.report}->>'executive_summary', 280)`,
  createdAt: researchSessions.createdAt,
  completedAt: researchSessions.completedAt,
  durationMs: researchSessions.durationMs,
  seenAt: researchSessions.seenAt,
  nextRoundAt: researchSessions.nextRoundAt,
  heartbeatAt: researchSessions.heartbeatAt,
};

const madeAt = sql`date_trunc('milliseconds', ${researchSessions.createdAt})`;
export const cursorOf = (card: Pick<RunCard, 'id' | 'createdAt'>) => `${card.createdAt}|${card.id}`;

function statusFilter(status: string): SQL | undefined {
  if (status === 'live') return inArray(researchSessions.status, LIVE_STORED);
  if (status === 'done') return inArray(researchSessions.status, ['complete', 'partial']);
  if (status === 'stopped') return inArray(researchSessions.status, ['failed', 'cancelled']);
  if (status === 'working') return inArray(researchSessions.status, ['working', ...OLD_PHASES]);
  return eq(researchSessions.status, status);
}

export async function runCards(
  o: { access?: AreaAccess; q?: string; kind?: string; status?: string; cursor?: string; limit?: number; ids?: string[] } = {},
): Promise<RunCard[]> {
  const access = o.access ?? OWNER_ACCESS;
  const limit = Math.min(100, Math.max(1, Math.floor(o.limit || 40)));
  const q = o.q?.trim().slice(0, 200).replace(/[\\%_]/g, '\\$&');
  const [at, lastId] = (o.cursor ?? '').split('|');
  const after = lastId && Number.isFinite(Date.parse(at)) ? sql`(${madeAt}, ${researchSessions.id}) < (${at}::timestamptz, ${lastId})` : undefined;
  if (o.ids && !o.ids.length) return [];

  const rows = await db
    .select(cardColumns)
    .from(researchSessions)
    .where(
      and(
        readable(researchSessions.principalId, access),
        q ? or(ilike(researchSessions.topic, `%${q}%`), sql`${researchSessions.report}->>'executive_summary' ILIKE ${`%${q}%`}`) : undefined,
        o.kind ? eq(researchSessions.kind, o.kind) : undefined,
        o.status ? statusFilter(o.status) : undefined,
        o.ids ? inArray(researchSessions.id, o.ids) : undefined,
        after,
      ),
    )
    .orderBy(sql`${madeAt} DESC`, desc(researchSessions.id))
    .limit(limit);
  if (!rows.length) return [];

  const ids = rows.map((r) => r.id);
  const [sourceRows, factRows, updateRows] = await Promise.all([
    db
      .select({
        id: sources.sessionId,
        n: count(),
        fresh: sql<number>`count(*) filter (where ${sources.fetchedAt} > ${researchSessions.seenAt})::int`,
      })
      .from(sources)
      .innerJoin(researchSessions, eq(researchSessions.id, sources.sessionId))
      .where(inArray(sources.sessionId, ids))
      .groupBy(sources.sessionId),
    db
      .select({ id: facts.sessionId, n: count() })
      .from(facts)
      .where(and(inArray(facts.sessionId, ids), isNull(facts.dismissedAt), sql`${facts.deskState} <> 'archived'`, eq(facts.isCounterfactual, false)))
      .groupBy(facts.sessionId),
    db
      .select({ id: researchUpdates.sessionId, n: count() })
      .from(researchUpdates)
      .innerJoin(researchSessions, eq(researchSessions.id, researchUpdates.sessionId))
      .where(and(inArray(researchUpdates.sessionId, ids), sql`(${researchSessions.seenAt} IS NULL OR ${researchUpdates.createdAt} > ${researchSessions.seenAt})`))
      .groupBy(researchUpdates.sessionId),
  ]);
  const bySource = new Map(sourceRows.map((r) => [r.id, r]));
  const byFact = new Map(factRows.map((r) => [r.id, Number(r.n)]));
  const byUpdate = new Map(updateRows.map((r) => [r.id, Number(r.n)]));
  const now = new Date();

  return rows.map((r) => {
    const status = viewStatus(r.status);
    const found = bySource.get(r.id);
    const numbers = { sources: Number(found?.n ?? 0), findings: byFact.get(r.id) ?? 0, newSources: Number(found?.fresh ?? 0) };
    return {
      id: r.id,
      topic: r.topic,
      kind: r.kind as ResearchKind,
      mode: r.mode,
      engine: r.engine,
      depth: r.depth,
      status,
      live: status === 'draft' || status === 'working' || status === 'resting' || status === 'paused',
      sentence: statusSentence({ status, ...numbers, seenAt: r.seenAt, nextRoundAt: r.nextRoundAt, stalled: isStalled(r, now.getTime()) }, now),
      summary: r.summary ?? '',
      createdAt: r.createdAt.toISOString(),
      completedAt: iso(r.completedAt),
      durationMs: r.durationMs,
      newCount: byUpdate.get(r.id) ?? 0,
      sources: numbers.sources,
      findings: numbers.findings,
      href: `/research/${r.id}`,
    };
  });
}

export interface BoardView {
  lead: { card: RunCard; headline: string; body: string | null; material: boolean; at: string } | null;
  live: RunCard[];
  recent: RunCard[];
  library: { total: number; byKind: Array<{ kind: string; n: number }> };
}

export async function boardView(access: AreaAccess = OWNER_ACCESS): Promise<BoardView> {
  const mine = readable(researchSessions.principalId, access);
  const [live, latest, kinds, news] = await Promise.all([
    runCards({ access, status: 'live', limit: 12 }),
    runCards({ access, limit: 30 }),
    db.select({ kind: researchSessions.kind, n: count() }).from(researchSessions).where(mine).groupBy(researchSessions.kind),
    db
      .select({ update: researchUpdates })
      .from(researchUpdates)
      .innerJoin(researchSessions, eq(researchSessions.id, researchUpdates.sessionId))
      .where(and(mine, sql`${researchUpdates.createdAt} > now() - interval '14 days'`))
      // What changes a conclusion leads; otherwise the newest thing.
      .orderBy(desc(researchUpdates.material), desc(researchUpdates.createdAt))
      .limit(1),
  ]);
  const update = news[0]?.update;
  const [card] = update ? await runCards({ access, ids: [update.sessionId] }) : [];
  return {
    lead: update && card ? { card, headline: update.headline, body: update.body, material: update.material, at: update.createdAt.toISOString() } : null,
    live,
    recent: latest.filter((c) => !c.live).slice(0, 8),
    library: { total: kinds.reduce((n, k) => n + Number(k.n), 0), byKind: kinds.map((k) => ({ kind: k.kind, n: Number(k.n) })) },
  };
}

// ---- The graph --------------------------------------------------------------
// The shape Drive's Connections asks for: one name or thing, and what it is tied to.

type NameGroup = 'person' | 'organisation' | 'project' | 'place' | 'topic';
interface NameRef { id: string; name: string; group: NameGroup }
interface Name extends NameRef { type: string; summary: string | null; things: number }
interface Thing { ref: string; kind: string; title: string; says: string; day: string | null; until: string | null; href: string | null; names: NameRef[] }
export interface GraphTie { id: string; label: string; group: NameGroup | 'thing'; kind?: string; how: string }
export interface GraphAbout { name: Name | null; thing: Thing | null; ties: GraphTie[]; with: Array<Thing & { why: string }> }

const MAX_TIES = 40;

export function groupOf(type: string): NameGroup {
  const t = type.toLowerCase();
  if (t === 'person') return 'person';
  if (t === 'organisation' || t === 'organization' || t === 'company') return 'organisation';
  if (t === 'location' || t === 'place') return 'place';
  return t === 'project' ? 'project' : 'topic';
}

const thingOf = (run: { id: string; topic: string; report: unknown; createdAt: Date }, names: NameRef[] = []): Thing => ({
  ref: `research:${run.id}`,
  kind: 'research',
  title: run.topic,
  says: summaryOf(run.report).slice(0, 240),
  day: run.createdAt.toISOString().slice(0, 10),
  until: null,
  href: `/research/${run.id}`,
  names,
});

const words = (relationship: string) => relationship.replace(/[_-]+/g, ' ').toLowerCase();

/** `about` is a name's id, `research:<run id>`, or `article:<source id>`. Null when it is not there. */
export async function graphAbout(run: ResearchSession, about: string, access: AreaAccess): Promise<GraphAbout | null> {
  if (about.startsWith('research:') && about !== `research:${run.id}`) {
    const [other] = await db.select().from(researchSessions).where(eq(researchSessions.id, about.slice('research:'.length))).limit(1);
    return other && canRead(other.principalId, access) ? graphAbout(other, `research:${other.id}`, access) : null;
  }
  if (about.startsWith('article:')) {
    const source = await sourceView(run.id, about.slice('article:'.length), { withText: false });
    if (!source) return null;
    const thing: Thing = { ref: about, kind: 'article', title: source.title, says: source.publisher ?? '', day: source.publishedAt?.slice(0, 10) ?? null, until: null, href: source.url, names: [] };
    return { name: null, thing, ties: [{ id: `research:${run.id}`, label: run.topic, group: 'thing', kind: 'research', how: 'read for it' }], with: [] };
  }

  const [names, edges] = await Promise.all([
    db.select().from(entities).where(eq(entities.sessionId, run.id)),
    db.select().from(relationships).where(eq(relationships.sessionId, run.id)),
  ]);
  const byId = new Map(names.map((n) => [n.id, n]));
  const degree = new Map<string, number>();
  for (const e of edges) for (const id of [e.fromEntityId, e.toEntityId]) if (id) degree.set(id, (degree.get(id) ?? 0) + 1);
  const nameTie = (n: (typeof names)[number], how: string): GraphTie => ({ id: n.id, label: n.name, group: groupOf(n.type), how });

  if (about === `research:${run.id}`) {
    const [links, list] = await Promise.all([connectionsOf(run.id, access), runSources(run, access)]);
    const strongest = [...names].sort((a, b) => (degree.get(b.id) ?? 0) - (degree.get(a.id) ?? 0) || a.name.localeCompare(b.name)).slice(0, MAX_TIES);
    const others = links.filter((l) => l.toKind === 'research');
    const rows = others.length ? await db.select().from(researchSessions).where(inArray(researchSessions.id, others.map((l) => l.toRef))) : [];
    const related = others.flatMap((l) => {
      const found = rows.find((r) => r.id === l.toRef);
      return found ? [{ ...thingOf(found), why: l.reason }] : [];
    });
    const ties: GraphTie[] = [
      ...strongest.map((n) => nameTie(n, 'in it')),
      ...related.map((r): GraphTie => ({ id: r.ref, label: r.title, group: 'thing', kind: 'research', how: r.why })),
      ...links.filter((l) => l.toKind !== 'research').map((l): GraphTie => ({ id: `${l.toKind}:${l.toRef}`, label: l.title, group: 'thing', kind: l.toKind, how: l.reason })),
      // Sources are weak ties: a few of the most used, after everything else.
      ...[...list].sort((a, b) => b.findings - a.findings).slice(0, 8).map((s): GraphTie => ({ id: `article:${s.id}`, label: s.title, group: 'thing', kind: 'article', how: 'read for it' })),
    ];
    const refs = strongest.slice(0, 12).map((n) => ({ id: n.id, name: n.name, group: groupOf(n.type) }));
    return { name: null, thing: thingOf(run, refs), ties, with: related };
  }

  const name = byId.get(about);
  if (!name) return null;
  const tied = new Map<string, GraphTie>();
  for (const e of [...edges].sort((a, b) => b.strength - a.strength)) {
    const other = e.fromEntityId === about ? e.toEntityId : e.toEntityId === about ? e.fromEntityId : null;
    const found = other && other !== about ? byId.get(other) : undefined;
    if (found && !tied.has(found.id)) tied.set(found.id, nameTie(found, words(e.relationshipType)));
  }
  return {
    name: { id: name.id, name: name.name, group: groupOf(name.type), type: name.type, summary: name.description, things: 1 },
    thing: null,
    ties: [...[...tied.values()].slice(0, MAX_TIES), { id: `research:${run.id}`, label: run.topic, group: 'thing', kind: 'research', how: 'in it' }],
    with: [],
  };
}
