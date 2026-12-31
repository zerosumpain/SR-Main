/** Asking one source one thing, once, and adding what is worth reading to the run. Shared by `look` and `challenge`. */
import { eq } from 'drizzle-orm';
import { db } from '$lib/db';
import { researchDocuments, sources, type ResearchStep } from '$lib/db/schema';
import type { ResearchScope } from '$lib/deepdive/scope';
import { addSource } from '../page-store.server';
import { adapterFor } from '../sources/registry';
import type { Candidate } from '../types';
import { rankCandidates, terms } from './relevance';
import { done, once, type Run } from './run.server';

/** Asked of a source before ranking: code picks from these. */
const ASK_FOR = 12;

/** Sources that only ever hold their own pages. With "only these sites", the others are pointless to ask. */
const HOME: Record<string, string> = {
  govuk: 'gov.uk', legislation: 'legislation.gov.uk', caselaw: 'caselaw.nationalarchives.gov.uk', parliament: 'parliament.uk',
  ons: 'ons.gov.uk', datagovuk: 'data.gov.uk', arxiv: 'arxiv.org', github: 'github.com', 'github-issues': 'github.com',
  stackexchange: 'stackoverflow.com', npm: 'npmjs.com', wikipedia: 'wikipedia.org', openlibrary: 'openlibrary.org',
};
const within = (host: string, domain: string) => host === domain || host.endsWith(`.${domain}`);

/** Could this source return a page the run may use? */
export function sourceFits(id: string, scope: ResearchScope): boolean {
  if (scope.mode !== 'exclusive') return true;
  const home = HOME[id];
  return !home || scope.includeDomains.some((d) => within(home, d) || within(d, home));
}

/** "Only these sites", said in the way the two web searches understand. Code checks every address again afterwards. */
export function wordFor(id: string, query: string, scope: ResearchScope): string {
  if (scope.mode !== 'exclusive') return query;
  if (id === 'web') return `${query} (${scope.includeDomains.slice(0, 5).map((d) => `site:${d}`).join(' OR ')})`;
  if (id === 'grounded') return `${query} Use only these sites: ${scope.includeDomains.join(', ')}.`;
  return query;
}

export interface Lookup {
  /** The name this search is remembered under on the step. */
  mark: string;
  source: string;
  query: string;
  since?: string;
  take: number;
  leadId?: string;
}

export async function lookUp(step: ResearchStep, run: Run, o: Lookup, signal: AbortSignal): Promise<{ sourceIds: string[]; found: number }> {
  let got = done<{ found: number; chosen: Candidate[] }>(step, o.mark);
  if (!got) {
    const adapter = adapterFor(o.source);
    if (!adapter) throw new Error(`There is no source called "${o.source}".`);
    const since = o.since ? new Date(o.since) : undefined;
    const found = await adapter.search(wordFor(o.source, o.query, run.scope), { limit: ASK_FOR, since, signal });
    signal.throwIfAborted();
    const have = new Set(
      (await db.select({ key: researchDocuments.key }).from(sources).innerJoin(researchDocuments, eq(researchDocuments.id, sources.documentId)).where(eq(sources.sessionId, run.row.id)))
        .map((d) => d.key),
    );
    const chosen = rankCandidates(found, { question: [...new Set([...run.question, ...terms(o.query)])], scope: run.scope, have, take: o.take });
    // Only what we mean to read is kept: some search terms do not allow the rest to be stored.
    got = await once(step, o.mark, () => ({ found: found.length, chosen }));
  }
  const sourceIds: string[] = [];
  for (const candidate of got.chosen) {
    const added = await addSource({ sessionId: run.row.id, candidate, addedBy: 'search', leadId: o.leadId });
    sourceIds.push(added.sourceId);
  }
  return { sourceIds, found: got.found };
}
