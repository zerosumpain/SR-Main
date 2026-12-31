import { afterAll, describe, expect, it } from 'vitest';
import { eq, inArray } from 'drizzle-orm';
import { db } from '$lib/db';
import { researchDocuments, researchSessions, researchSteps, sources } from '$lib/db/schema';
import { deleteResearchSessionRows } from '$lib/deepdive/delete-session';
import { tellOwner } from '$lib/research/steps/tell.server';
import { takeTurns } from '$lib/research/test-lock';
import { researchFor, startResearch } from './research.server';

// Research asked for by jkai, against a real database. Nothing here searches, reads a page or calls a model.
takeTurns();

const TAG = `aim${Math.random().toString(36).slice(2, 10)}`;
const made: string[] = [];
const docs: string[] = [];
const ask = async (outside: string) => {
  const id = (await startResearch({ ambitionId: TAG, outside }))!;
  made.push(id);
  return id;
};
const finish = (id: string, report: object | null, status = 'complete') =>
  db.update(researchSessions).set({ status, report, completedAt: new Date() }).where(eq(researchSessions.id, id));

afterAll(async () => {
  for (const id of made) await db.transaction((tx) => deleteResearchSessionRows(tx, id));
  if (docs.length) await db.delete(researchDocuments).where(inArray(researchDocuments.id, docs));
});

describe('research for an ambition', () => {
  it('starts one small run on the question alone, and finds it again by the ambition', async () => {
    const id = await ask('Which used upright piano is worth £600?');
    const [run] = await db.select().from(researchSessions).where(eq(researchSessions.id, id));
    expect(run).toMatchObject({ topic: 'Which used upright piano is worth £600?', kind: 'decision', mode: 'once', principalId: 'owner', seedContext: { ambitionId: TAG }, limits: { maxRounds: 1, maxDocuments: 20 } });
    expect(await db.$count(researchSteps, eq(researchSteps.sessionId, id))).toBe(1);
    expect(await researchFor(TAG)).toEqual([expect.objectContaining({ id, state: 'running', found: null, href: `/research/${id}` })]);
    expect(await researchFor('somebody-else')).toEqual([]);
  });

  it('brings back the answer with the address of each page it cites, and no notice goes out', async () => {
    const id = await ask('How do adults learn to read music?');
    for (const n of [1, 2]) {
      const url = `https://example.test/${TAG}/${n}`;
      const [doc] = await db.insert(researchDocuments).values({ key: `${TAG}-${n}`, url, title: `Page ${n}`, publisher: 'example.test', kind: 'page' } as typeof researchDocuments.$inferInsert).returning();
      docs.push(doc.id);
      await db.insert(sources).values({ sessionId: id, url, title: `Page ${n}`, documentId: doc.id, number: n, phase: 1 } as typeof sources.$inferInsert);
    }
    await finish(id, { engine: 'steps', executive_summary: 'Short daily practice.', answer: 'Ten minutes a day beats an hour a week [2].' });
    const [newest] = await researchFor(TAG);
    expect(newest).toMatchObject({ id, state: 'done' });
    expect(newest.found).toBe(`Ten minutes a day beats an hour a week [2].\n\nPages it cites:\n[2] Page 2 https://example.test/${TAG}/2`);
    expect((await tellOwner(new Date())).finished).toBe(0);
  });

  it('says when one did not come off, and takes nothing further from one that read a file of his', async () => {
    const id = await ask('What did not work?');
    await finish(id, null, 'failed');
    expect((await researchFor(TAG))[0]).toMatchObject({ state: 'failed', found: null });
    await db.insert(sources).values({ sessionId: id, url: 'drive:made-up', title: 'A file', number: 1, phase: 1 } as typeof sources.$inferInsert);
    await finish(id, { engine: 'steps', answer: 'From the file.' });
    expect((await researchFor(TAG))[0]).toMatchObject({ state: 'done', found: null });
  });
});
