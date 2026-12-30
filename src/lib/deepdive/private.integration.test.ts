/** What a run may pass on to one that follows it, against a real database. */
import { afterEach, describe, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import { db } from '$lib/db';
import { researchSessions, sources } from '$lib/db/schema';
import { openSeed, privateRuns, usesPrivate } from './private.server';

const made: string[] = [];
async function run(url: string, parentSessionId: string | null = null) {
  const [row] = await db.insert(researchSessions).values({ topic: 'itest private', status: 'complete', parentSessionId }).returning();
  made.push(row.id);
  await db.insert(sources).values({ sessionId: row.id, url, title: 'A page', domain: 'example.test', category: 'web', phase: 1 });
  return row.id;
}
afterEach(async () => {
  for (const id of made.splice(0).reverse()) {
    await db.delete(sources).where(eq(sources.sessionId, id));
    await db.delete(researchSessions).where(eq(researchSessions.id, id));
  }
});

const seedContext = {
  type: 'branch', parentTopic: 'The question asked', parentGoals: ['A goal'], instruction: 'Focus on costs',
  parentFindings: 'Found', factContents: ['Found'], gapDescription: 'Found', hypothesisText: 'Found', clusterTitle: 'Found', clusterSummary: 'Found', entityNames: ['Found'], suggestedQueries: ['Found'],
};

describe('openSeed', () => {
  it('passes on what a public run found', async () => {
    const parentSessionId = await run('https://example.test/a');
    expect(await usesPrivate(parentSessionId)).toBe(false);
    expect(await openSeed({ seedContext, parentSessionId })).toEqual(seedContext);
  });

  it('keeps back everything found by a run that read a file of the owner\u2019s', async () => {
    const parentSessionId = await run('drive:itest-file');
    const open = await openSeed({ seedContext, parentSessionId });
    expect(open).toEqual({ type: 'branch', parentTopic: 'The question asked', parentGoals: ['A goal'], instruction: 'Focus on costs' });
    expect(JSON.stringify(open)).not.toContain('Found');
  });

  it('passes on nothing from what intel knows, and copes with no background', async () => {
    expect(await openSeed({ seedContext: { fromIntel: true, articleText: 'Known' }, parentSessionId: null })).toEqual({});
    expect(await openSeed({ seedContext: null, parentSessionId: null })).toEqual({});
  });
});

describe('privateRuns', () => {
  it('follows a run back through every one it came from', async () => {
    const first = await run('drive:itest-file');
    const second = await run('https://example.test/b', first);
    const third = await run('https://example.test/c', second);
    const other = await run('https://example.test/d');
    expect(await privateRuns([first, second, third, other])).toEqual(new Set([first, second, third]));
    expect(await usesPrivate(third)).toBe(true);
    expect(JSON.stringify(await openSeed({ seedContext, parentSessionId: third }))).not.toContain('Found');
  });

  it('copes with runs that name each other as parent', async () => {
    const a = await run('https://example.test/e');
    const b = await run('https://example.test/f', a);
    await db.update(researchSessions).set({ parentSessionId: b }).where(eq(researchSessions.id, a));
    expect(await privateRuns([a, b])).toEqual(new Set());
    await db.update(researchSessions).set({ parentSessionId: null }).where(eq(researchSessions.id, a));
  });
});
