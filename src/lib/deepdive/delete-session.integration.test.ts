/**
 * Deleting runs against a real database: everything a run owns goes, through
 * the bulk route too, and a stored page another run or a watch still uses stays.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { eq, inArray } from 'drizzle-orm';
import { db } from '$lib/db';
import {
  facts, factEvidence, researchArtefacts, researchDocuments, researchDocumentVersions, researchLinks,
  researchSessions, researchSteps, researchUpdates, researchWatches, sources,
} from '$lib/db/schema';
import { deleteResearchSessionRows } from './delete-session';

vi.mock('$lib/server/area-scope', async (original) => ({
  ...(await original<typeof import('$lib/server/area-scope')>()),
  areaAccess: async () => ({ level: 'owner', own: 'owner' }),
  writable: (column: never) => eq(column, 'itest-delete'),
}));
vi.mock('$lib/deepdive/worker', () => ({ startResearch: () => {} }));

const runs: string[] = [];
const documents: string[] = [];

async function run(principalId = 'itest-delete') {
  const [row] = await db.insert(researchSessions).values({ topic: 'itest delete', engine: 'steps', principalId }).returning();
  runs.push(row.id);
  return row.id;
}
async function document(name: string) {
  const [row] = await db.insert(researchDocuments).values({ key: `itest-delete:${name}:${Date.now()}`, url: 'https://example.test/' }).returning();
  documents.push(row.id);
  return row.id;
}
async function cite(sessionId: string, documentId: string) {
  const [row] = await db.insert(sources).values({ sessionId, documentId, url: 'https://example.test/', phase: 0 }).returning();
  return row.id;
}
const left = async () => (await db.select({ id: researchDocuments.id }).from(researchDocuments).where(inArray(researchDocuments.id, documents))).map((r) => r.id);

afterEach(async () => {
  for (const id of runs.splice(0)) await db.transaction((tx) => deleteResearchSessionRows(tx, id));
  if (documents.length) await db.delete(researchDocuments).where(inArray(researchDocuments.id, documents.splice(0)));
});

describe.skipIf(!process.env.DATABASE_URL)('deleting a research run', () => {
  it('takes everything the run owns and keeps the pages others still use', async () => {
    const [gone, other] = [await run(), await run()];
    const [own, shared, watched, watchedByRun] = [await document('own'), await document('shared'), await document('watched'), await document('watched-by-run')];
    const sourceId = await cite(gone, own);
    await cite(gone, shared);
    await cite(gone, watched);
    await cite(other, shared);
    await db.insert(researchWatches).values([{ documentId: watched }, { documentId: watchedByRun, sessionId: gone }]);
    await db.insert(researchDocumentVersions).values({ documentId: own, text: 'before', contentHash: 'h' });
    const [fact] = await db.insert(facts).values({ sessionId: gone, sourceId, content: 'f' }).returning();
    await db.insert(factEvidence).values({ sessionId: gone, factId: fact.id, sourceId, quote: 'q' });
    await db.insert(researchSteps).values({ sessionId: gone, kind: 'look', key: 'a' });
    await db.insert(researchUpdates).values({ sessionId: gone, kind: 'note', headline: 'h' });
    await db.insert(researchArtefacts).values({ sessionId: gone, kind: 'chart', title: 't' });
    await db.insert(researchLinks).values([
      { sessionId: gone, toKind: 'research', toRef: other, title: 't', reason: 'r', how: 'page' },
      { sessionId: other, toKind: 'research', toRef: gone, title: 't', reason: 'r', how: 'page' },
    ]);

    await db.transaction((tx) => deleteResearchSessionRows(tx, gone));

    expect((await left()).sort()).toEqual([shared, watched].sort());
    for (const table of [facts, factEvidence, researchSteps, researchUpdates, researchArtefacts, researchLinks]) {
      expect(await db.select().from(table).where(eq(table.sessionId, gone))).toEqual([]);
    }
    expect(await db.select().from(researchLinks).where(eq(researchLinks.sessionId, other))).toEqual([]);
    expect(await db.select().from(researchDocumentVersions).where(eq(researchDocumentVersions.documentId, own))).toEqual([]);
  });

  it('the bulk delete removes a run with facts, and only runs the caller may change', async () => {
    const mine = await run();
    const theirs = await run('itest-delete-other');
    const sourceId = await cite(mine, await document('bulk'));
    await db.insert(facts).values({ sessionId: mine, sourceId, content: 'f' });

    const { DELETE } = await import('../../routes/api/research/+server');
    const request = new Request('https://example.test/api/research', { method: 'DELETE', body: JSON.stringify({ ids: [mine, theirs] }) });
    const res = await DELETE({ request } as never);

    expect(await res.json()).toEqual({ deleted: 1 });
    const still = await db.select({ id: researchSessions.id }).from(researchSessions).where(inArray(researchSessions.id, [mine, theirs]));
    expect(still.map((r) => r.id)).toEqual([theirs]);
    expect(await left()).toEqual([]);
  });
});
