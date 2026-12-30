import { retrieveMemories } from '$lib/jkai/memory/retrieve.server';
// Unified Knowledge Recall — one search that fans out across every place JKai
// remembers things: intel notes + the entity graph, /drive file embeddings,
// deep-dive research facts, personal memory, and datastore records. Each branch
// reuses the store's OWN search primitive; this module only normalises + merges
// + ranks. Best-effort: a failing branch degrades to empty (recorded in
// `errors`) rather than failing the whole recall.
import { db } from '$lib/db';
import { and, desc, ilike, isNull } from 'drizzle-orm';
import { jkaiMemories } from '$lib/db/schema';
import { searchFiles } from '$lib/file-index/search';
import { searchResearch } from '$lib/deepdive/research-search';
import { searchIntel, type IntelItem } from '$lib/intel-client/read';
import { OWNER_INTEL_SCOPE, type IntelScope } from '$lib/intel-client/scope';
import type { AreaAccess } from '$lib/server/area-predicates';
import { listCollections, queryRecords } from '$lib/datastore';

export type KnowledgeSource = 'notes' | 'entities' | 'files' | 'research' | 'memory' | 'datastore' | 'activity';
export const ALL_SOURCES: KnowledgeSource[] = ['notes', 'entities', 'files', 'research', 'memory', 'datastore', 'activity'];

export interface KnowledgeHit {
  source: KnowledgeSource;
  /** Human-readable label for the hit (file source, research topic, memory category, collection name). */
  title: string;
  /** The matched passage / content. */
  passage: string;
  /** 0..1 relevance. Semantic branches report cosine similarity; keyword branches a fixed prior. */
  score: number;
  matchKind: 'semantic' | 'keyword';
  /** Ids/urls for citation + deep-linking, shape depends on source. */
  ref: Record<string, unknown>;
}

export interface KnowledgeSearchOptions {
  sources?: KnowledgeSource[];
  /** Max hits kept per source before the global merge (default 5). */
  limitPerSource?: number;
  /** Which datastore collections to keyword-search. Omit = every non-system collection. */
  datastoreCollections?: string[];
  /**
   * A member's recall: only what they may already read. Omitted = the owner's
   * reach (every store). Given, the intel branches search `intel` (skipped when
   * null), research searches `research` (skipped when null), and files, memory,
   * datastore and activity — all the owner's own — are never searched.
   */
  reader?: { intel: IntelScope | null; research: AreaAccess | null };
  /** Leave out research that may say what is in the owner's files: for any reader but him in his own chat. */
  openResearchOnly?: boolean;
}

/** The stores a member's recall may ever touch. */
const MEMBER_SOURCES: ReadonlySet<KnowledgeSource> = new Set(['notes', 'entities', 'research']);

export interface KnowledgeSearchResult {
  query: string;
  hits: KnowledgeHit[];
  counts: Record<KnowledgeSource, number>;
  errors: Partial<Record<KnowledgeSource, string>>;
}

const KEYWORD_SCORE = 0.45; // moderate prior so keyword hits interleave under strong semantic ones
const MAX_DATASTORE_COLLECTIONS = 12;
const MAX_RECORDS_PER_COLLECTION = 100;
const MAX_PASSAGE = 600;

function clip(s: string): string {
  const t = (s ?? '').toString();
  return t.length > MAX_PASSAGE ? t.slice(0, MAX_PASSAGE) + '…' : t;
}

/**
 * Intel notes + entities share one `searchIntel` call — it embeds the query
 * once and queries both tables. Splitting them into two independent branches
 * would pay for the embedding twice for identical results.
 */
function intelSplit(query: string, limit: number, scope: IntelScope = OWNER_INTEL_SCOPE): {
  notes: () => Promise<KnowledgeHit[]>;
  entities: () => Promise<KnowledgeHit[]>;
} {
  let shared: Promise<IntelItem[]> | null = null;
  const items = (): Promise<IntelItem[]> => {
    // Over-fetch: `limit` applies per kind after the split, and searchIntel
    // caps the merged list.
    shared ??= searchIntel(query, { limit: Math.min(limit * 2, 50), ordering: 'relevant' }, scope).then((r) => r.items);
    return shared;
  };

  const toHit = (source: 'notes' | 'entities', i: IntelItem): KnowledgeHit => ({
    source,
    title: i.title,
    passage: clip(i.snippet),
    score: i.score,
    matchKind: 'semantic',
    ref: {
      intelId: i.id,
      kind: i.kind,
      url: i.kind === 'note' ? `/jkai/intel/notes/${i.id}` : `/jkai/intel/entities/${i.id}`,
      entityType: i.metadata?.entityType,
      sourceUrl: i.url,
    },
  });

  return {
    // Auto-extracted notes are dropped: their text is the file/research text,
    // already returned by those branches. Their value is the entities they
    // minted, which the entities branch surfaces.
    notes: async () =>
      (await items())
        .filter((i) => i.kind === 'note' && !i.metadata?.autoKind)
        .slice(0, limit)
        .map((i) => toHit('notes', i)),
    entities: async () =>
      (await items())
        .filter((i) => i.kind === 'entity')
        .slice(0, limit)
        .map((i) => toHit('entities', i)),
  };
}

async function branchFiles(query: string, limit: number): Promise<KnowledgeHit[]> {
  const hits = await searchFiles(query, { topK: limit });
  return hits.map((h) => ({
    source: 'files' as const,
    title: h.source || 'file',
    passage: clip(h.passage),
    score: h.score,
    matchKind: 'semantic' as const,
    // Carry the FULL citation identity file_search exposes (modality +
    // char offsets) so an @knowledge-promoted chip can jump the viewer to
    // the exact passage, identical to a direct @files chip.
    ref: {
      fileId: h.fileId,
      source: h.source,
      chunkOrd: h.chunkOrd,
      modality: h.modality,
      charStart: h.charStart,
      charEnd: h.charEnd,
    },
  }));
}

async function branchResearch(query: string, limit: number, visibleTo?: AreaAccess, openOnly?: boolean): Promise<KnowledgeHit[]> {
  const hits = await searchResearch(query, { topK: limit, visibleTo, openOnly });
  return hits.map((h) => ({
    source: 'research' as const,
    title: h.sessionTopic || 'research',
    passage: clip(h.passage),
    score: h.score,
    matchKind: 'semantic' as const,
    ref: {
      factId: h.factId,
      sessionId: h.sessionId,
      sourceUrl: h.sourceUrl,
      sourceTitle: h.sourceTitle,
      // How the finding stands, and from when: a disputed one must not read as a plain fact.
      standing: h.standing,
      date: h.date,
      url: `/research/${h.sessionId}`,
    },
  }));
}

async function branchMemory(query: string, limit: number): Promise<KnowledgeHit[]> {
  const q = query.trim();
  if (!q) return [];
  const rows = await retrieveMemories(q, undefined, limit);
  return rows.map((r) => ({
    source: 'memory' as const,
    title: r.category || 'memory',
    passage: clip(r.content),
    score: KEYWORD_SCORE,
    matchKind: 'keyword' as const,
    ref: { memoryId: r.id, category: r.category, confidence: r.confidence, provenance: r.provenance, updatedAt: r.updatedAt },
  }));
}

async function branchDatastore(
  query: string,
  limit: number,
  collections?: string[],
): Promise<KnowledgeHit[]> {
  const q = query.trim().toLowerCase();
  if (!q) return [];
  let slugs = collections;
  if (!slugs) {
    const cols = await listCollections('owner');
    slugs = cols.filter((c) => !c.isSystem).map((c) => c.slug).slice(0, MAX_DATASTORE_COLLECTIONS);
  }
  const hits: KnowledgeHit[] = [];
  for (const slug of slugs) {
    if (hits.length >= limit) break;
    let records;
    try {
      ({ records } = await queryRecords(slug, { limit: MAX_RECORDS_PER_COLLECTION }, 'owner'));
    } catch {
      continue; // a missing/forbidden collection just contributes nothing
    }
    for (const rec of records) {
      const blob = JSON.stringify(rec.data ?? {});
      if (blob.toLowerCase().includes(q)) {
        hits.push({
          source: 'datastore',
          title: `${slug}/${rec.key ?? rec.id}`,
          passage: clip(blob),
          score: KEYWORD_SCORE,
          matchKind: 'keyword',
          ref: { collection: slug, key: rec.key ?? rec.id },
        });
        if (hits.length >= limit) break;
      }
    }
  }
  return hits;
}

async function branchActivity(query: string, limit: number): Promise<KnowledgeHit[]> {
  const { loadActivitySources } = await import('$lib/activity/policy/source-context.server');
  const { searchActivityEvents } = await import('$lib/activity/store/summary.server');
  const { principalId, sources, overall } = await loadActivitySources();
  if (overall === 'unavailable') throw new Error('Activity sources are unavailable or not granted');
  const ids = sources.filter(s => s.grants.activity && s.grants.metadata).map(s => s.id);
  const results = await searchActivityEvents(principalId, { query, limit, connectionIds: ids });
  const data = { results, coverage: overall };
  return data.results.map(r => ({ source: 'activity', title: String(r.object?.label ?? r.type),
    passage: clip(JSON.stringify({ type: r.type, measures: r.measures, occurredAt: r.occurredAt, observedAt: r.observedAt })),
    score: KEYWORD_SCORE, matchKind: 'keyword', ref: { eventId: r.id, url: `/jkai/activity/${r.id}`, evidenceMode: r.evidenceMode, occurredAt: r.occurredAt, observedAt: r.observedAt, coverage: data.coverage } }));
}

/**
 * Fan out `query` across every knowledge store in parallel, merge, and rank by
 * score (semantic similarity for files/research, a keyword prior for
 * memory/datastore). Resilient: a branch that throws is recorded in `errors`
 * and contributes no hits.
 */
export async function searchKnowledge(
  query: string,
  options: KnowledgeSearchOptions = {},
): Promise<KnowledgeSearchResult> {
  const reader = options.reader;
  const allowed = (s: KnowledgeSource) =>
    !reader ||
    (MEMBER_SOURCES.has(s) && (s === 'research' ? reader.research !== null : reader.intel !== null));
  const sources = (options.sources?.length ? options.sources : ALL_SOURCES).filter(allowed);
  const perSource = Math.min(Math.max(options.limitPerSource ?? 5, 1), 20);

  // Per-branch timeout: without it one hung branch (files/research each await
  // an embedding provider) blocks the whole response even when every other
  // store answered in milliseconds. A timed-out branch reports as an error.
  const BRANCH_TIMEOUT_MS = 15_000;
  const withTimeout = (p: Promise<KnowledgeHit[]>, source: KnowledgeSource): Promise<KnowledgeHit[]> =>
    new Promise((resolve, reject) => {
      const t = setTimeout(() => reject(new Error(`${source} search timed out after ${BRANCH_TIMEOUT_MS}ms`)), BRANCH_TIMEOUT_MS);
      p.then(
        (v) => { clearTimeout(t); resolve(v); },
        (e) => { clearTimeout(t); reject(e); },
      );
    });

  const branches: Array<[KnowledgeSource, Promise<KnowledgeHit[]>]> = [];
  const intel = intelSplit(query, perSource, reader?.intel ?? OWNER_INTEL_SCOPE);
  if (sources.includes('notes')) branches.push(['notes', withTimeout(intel.notes(), 'notes')]);
  if (sources.includes('entities')) branches.push(['entities', withTimeout(intel.entities(), 'entities')]);
  if (sources.includes('files')) branches.push(['files', withTimeout(branchFiles(query, perSource), 'files')]);
  if (sources.includes('research'))
    branches.push(['research', withTimeout(branchResearch(query, perSource, reader?.research ?? undefined, options.openResearchOnly), 'research')]);
  if (sources.includes('activity')) branches.push(['activity', withTimeout(branchActivity(query, perSource), 'activity')]);
  if (sources.includes('memory')) branches.push(['memory', withTimeout(branchMemory(query, perSource), 'memory')]);
  if (sources.includes('datastore'))
    branches.push(['datastore', withTimeout(branchDatastore(query, perSource, options.datastoreCollections), 'datastore')]);

  const settled = await Promise.allSettled(branches.map(([, p]) => p));

  const hits: KnowledgeHit[] = [];
  const counts = { notes: 0, entities: 0, files: 0, research: 0, memory: 0, datastore: 0, activity: 0 } as Record<KnowledgeSource, number>;
  const errors: Partial<Record<KnowledgeSource, string>> = {};

  settled.forEach((res, i) => {
    const source = branches[i][0];
    if (res.status === 'fulfilled') {
      counts[source] = res.value.length;
      hits.push(...res.value);
    } else {
      errors[source] = res.reason instanceof Error ? res.reason.message : String(res.reason);
    }
  });

  hits.sort((a, b) => b.score - a.score);
  return { query, hits, counts, errors };
}
