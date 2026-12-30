/** Citation numbers, stored pages, watches and keeping in Drive against a real database. The network is stubbed. */
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, afterEach, describe, expect, it, vi } from 'vitest';
import { eq, inArray, like } from 'drizzle-orm';

const files = mkdtempSync(join(tmpdir(), 'research-itest-'));
process.env.WORKFLOW_FILES_ROOT = files;

const net = vi.hoisted(() => ({ fetch: vi.fn() }));
vi.mock('$lib/server/safe-fetch', () => ({ CRAWLER_USER_AGENT: 'bot', guardedPublicFetch: net.fetch }));
vi.mock('$lib/server/ssrf-guard', () => ({ assertPublicUrl: async () => {} }));
vi.mock('./robots.server', () => ({ robotsVerdict: async () => 'allowed', waitTurn: async () => {}, holdHost: () => {} }));
vi.mock('./llm.server', () => ({ askText: async () => 'The fee went up.' }));
vi.mock('$lib/file-index/store', () => ({ reindexFileInBackground: () => {} }));
vi.mock('$lib/intel-client/outbox', () => ({ enqueueIntelJob: async () => {} }));

const { db } = await import('$lib/db');
const s = await import('$lib/db/schema');
const { addSource, readDocument } = await import('./page-store.server');
const { checkPage, queueDueWatches, watchDocument } = await import('./watch.server');
const { keepInDrive } = await import('./drive.server');
const { runView } = await import('./view.server');

const { takeTurns } = await import('./test-lock');

takeTurns();

const runs: string[] = [];
const docs: string[] = [];
const tag = `itest-${process.pid}-${Date.now()}`;
const url = (name: string) => `https://${tag}.example/${name}`;
const filler = 'Schools in the area share a finance office and publish their charges each year. '.repeat(6);
const page = (fee: string, stamp = '3 May 2026') =>
  `<html><head><title>Charges</title></head><body><article><p>${filler}</p>\n<p>The fee is ${fee} a term.</p>\n<p>Last updated: ${stamp}</p></article></body></html>`;
const serve = (body: string, status = 200) =>
  net.fetch.mockImplementation(async (u: string) => ({
    status, ok: status < 300, headers: new Headers({ 'content-type': 'text/html' }), body: new TextEncoder().encode(body).buffer, finalUrl: u, truncated: false,
  }));

async function run(over: Partial<typeof s.researchSessions.$inferInsert> = {}) {
  const [row] = await db.insert(s.researchSessions).values({ topic: tag, engine: 'steps', status: 'working', ...over }).returning();
  runs.push(row.id);
  return row;
}
async function source(sessionId: string, name: string) {
  const added = await addSource({ sessionId, candidate: { url: url(name), title: name }, addedBy: 'search' });
  docs.push(added.documentId);
  return added;
}
const watchRow = async (id: string) => (await db.select().from(s.researchWatches).where(eq(s.researchWatches.id, id)))[0];
/** Run one check as the queue would. */
async function check(watchId: string, sessionId: string) {
  await db.update(s.researchWatches).set({ nextCheckAt: new Date(Date.now() - 1000) }).where(eq(s.researchWatches.id, watchId));
  await queueDueWatches(new Date());
  const step = (await db.select().from(s.researchSteps).where(eq(s.researchSteps.sessionId, sessionId))).find((x) => x.status === 'queued')!;
  const out = await checkPage({ step, signal: new AbortController().signal });
  await db.update(s.researchSteps).set({ status: 'done' }).where(eq(s.researchSteps.id, step.id));
  return out;
}

afterEach(async () => {
  for (const id of runs.splice(0)) {
    await db.delete(s.facts).where(eq(s.facts.sessionId, id));
    await db.delete(s.sources).where(eq(s.sources.sessionId, id));
    await db.delete(s.researchSessions).where(eq(s.researchSessions.id, id));
  }
  if (docs.length) await db.delete(s.researchDocuments).where(inArray(s.researchDocuments.id, docs.splice(0)));
  await db.delete(s.workflowFiles).where(like(s.workflowFiles.name, `research/${tag.slice(0, 20)}%`));
  await db.delete(s.driveFolderSettings).where(like(s.driveFolderSettings.path, `research/${tag.slice(0, 20)}%`));
});
afterAll(() => rmSync(files, { recursive: true, force: true }));

describe('addSource', () => {
  it('numbers sources once each, even when added at the same moment', async () => {
    const r = await run();
    const added = await Promise.all(['a', 'b', 'c', 'd', 'a', 'b'].map((n) => source(r.id, n)));
    expect(added.filter((a) => a.isNew)).toHaveLength(4);
    const rows = await db.select().from(s.sources).where(eq(s.sources.sessionId, r.id));
    expect(rows.map((x) => x.number).sort()).toEqual([1, 2, 3, 4]);
  });
});

describe('readDocument', () => {
  it('stores the page, then serves it without asking again, and keeps it through a refusal', async () => {
    const r = await run();
    const { documentId } = await source(r.id, 'read');
    serve(page('£10'));
    const first = await readDocument(documentId);
    expect(first).toMatchObject({ state: 'ok', changed: false });
    expect(first.document.text).toContain('£10');
    net.fetch.mockClear();
    expect((await readDocument(documentId)).state).toBe('unchanged');
    expect(net.fetch).not.toHaveBeenCalled();
    serve('', 403);
    const refused = await readDocument(documentId, { maxAgeMs: 0 });
    expect(refused.state).toBe('blocked');
    expect(refused.document).toMatchObject({ fetchState: 'ok' });
    expect(refused.document.text).toContain('£10');
  });

  it('never stores a refusal page as the text', async () => {
    const r = await run();
    const { documentId } = await source(r.id, 'wall');
    serve('<html><head><title>Just a moment...</title></head><body><p>Checking your browser before you reach the site you asked for.</p></body></html>');
    const got = await readDocument(documentId);
    expect(got.state).toBe('blocked');
    expect(got.document).toMatchObject({ text: null, fetchState: 'blocked' });
  });
});

describe('watching', () => {
  it('counts a change only when seen twice, and says which finding lost its words', async () => {
    const r = await run();
    const { documentId, sourceId } = await source(r.id, 'watched');
    serve(page('£10'));
    await readDocument(documentId);
    const [fact] = await db.insert(s.facts).values({ sessionId: r.id, sourceId, content: 'The fee is £10.' }).returning();
    await db.insert(s.factEvidence).values({ sessionId: r.id, factId: fact.id, sourceId, quote: 'The fee is £10 a term.' });
    const watch = await watchDocument({ documentId, sessionId: r.id });
    expect((await watchDocument({ documentId, sessionId: r.id })).id).toBe(watch.id);

    serve(page('£10', '9 June 2026'));
    expect((await check(watch.id, r.id)).note).toContain('No change');

    serve('', 500);
    expect((await check(watch.id, r.id)).note).toContain('Could not check');
    expect(await watchRow(watch.id)).toMatchObject({ failedChecks: 1, pendingHash: null, lastChangedAt: null });

    serve(page('£12'));
    expect((await check(watch.id, r.id)).note).toContain('reading it again');
    // Another run reading the page now must not swallow the change.
    expect((await readDocument(documentId, { maxAgeMs: 0 })).document.text).toContain('£10');
    expect((await check(watch.id, r.id)).note).toContain('has changed');

    const [update] = await db.select().from(s.researchUpdates).where(eq(s.researchUpdates.sessionId, r.id));
    expect(update).toMatchObject({ kind: 'page-changed', factIds: [fact.id], sourceIds: [sourceId], material: true });
    const [version] = await db.select().from(s.researchDocumentVersions).where(eq(s.researchDocumentVersions.documentId, documentId));
    expect(version.text).toContain('£10');
    expect(version.changes).toEqual([
      { op: 'removed', text: 'The fee is £10 a term.' },
      { op: 'added', text: 'The fee is £12 a term.' },
    ]);
    expect((await watchRow(watch.id)).pendingHash).toBeNull();
  });

  it('queues a watch of no run once, however often it is asked', async () => {
    const r = await run();
    const { documentId } = await source(r.id, 'loose');
    const watch = await watchDocument({ documentId });
    const now = new Date(Date.now() + 1000);
    await Promise.all([queueDueWatches(now), queueDueWatches(now), queueDueWatches(now)]);
    const steps = await db.select().from(s.researchSteps).where(like(s.researchSteps.key, `check:${watch.id}:%`));
    await db.delete(s.researchSteps).where(like(s.researchSteps.key, `check:${watch.id}:%`));
    expect(steps).toHaveLength(1);
    expect(steps[0].sessionId).toBeNull();
  });

  it('ends at its end date', async () => {
    const r = await run();
    const { documentId } = await source(r.id, 'ended');
    const watch = await watchDocument({ documentId, sessionId: r.id, endsAt: new Date(Date.now() - 1000) });
    await queueDueWatches(new Date());
    expect((await watchRow(watch.id)).status).toBe('ended');
  });
});

describe('keepInDrive', () => {
  it('saves once into the run’s folder with a note, and refuses another person’s run', async () => {
    const r = await run();
    const { documentId, sourceId } = await source(r.id, 'kept');
    serve(page('£10'));
    const first = await keepInDrive(r.id, [sourceId]);
    expect(first.folder).toBe(`research/${tag.slice(0, 60)}-${r.id.slice(0, 8)}`);
    expect(first.outcomes[0].status).toBe('saved');
    expect((await keepInDrive(r.id, [sourceId])).outcomes[0].status).toBe('already-there');
    const [doc] = await db.select().from(s.researchDocuments).where(eq(s.researchDocuments.id, documentId));
    expect(doc.driveFileId).toBeTruthy();
    const names = (await db.select().from(s.workflowFiles).where(like(s.workflowFiles.name, `${first.folder}/%`))).map((f) => f.name);
    expect(names).toHaveLength(2);
    expect(names).toContain(`${first.folder}/About this research.md`);

    const theirs = await run({ principalId: 'u_someone' });
    await expect(keepInDrive(theirs.id, [])).rejects.toThrow('Only the owner');
  });

  it('ties each file to its run, follows a renamed folder and says when a copy is gone', async () => {
    const r = await run();
    const { sourceId } = await source(r.id, 'tied');
    serve(page('£10'));
    const { folder } = await keepInDrive(r.id, [sourceId]);
    const stored = async () => db.select().from(s.workflowFiles).where(like(s.workflowFiles.name, `%${r.id.slice(0, 8)}/%`));
    const said = (await stored()).map((f) => f.description).sort();
    expect(said[0]).toMatch(new RegExp(`^From research /research/${r.id}\\. Read \\d{1,2} \\w+ \\d{4}\\. Original: ${url('tied')} Question: `));
    expect(said[1]).toBe(`Research note /research/${r.id}. Question: ${tag}`);

    let view = await runView(r.id);
    expect(view.driveFolder).toBe(folder);
    expect(view.sources[0]).toMatchObject({ driveGone: false, driveFileId: expect.any(String) });

    // He renames the folder in Drive: every row's name changes and nothing else.
    const moved = `research/${tag.slice(0, 20)}-renamed-${r.id.slice(0, 8)}`;
    for (const f of await stored()) await db.update(s.workflowFiles).set({ name: f.name.replace(folder, moved) }).where(eq(s.workflowFiles.id, f.id));
    view = await runView(r.id);
    expect(view.driveFolder).toBe(moved);
    expect((await keepInDrive(r.id, [sourceId])).folder).toBe(moved);
    expect((await stored()).every((f) => f.name.startsWith(`${moved}/`))).toBe(true);

    await db.delete(s.workflowFiles).where(eq(s.workflowFiles.id, view.sources[0].driveFileId!));
    view = await runView(r.id);
    expect(view.sources[0]).toMatchObject({ driveGone: true, driveFileId: null });
    await db.delete(s.workflowFiles).where(like(s.workflowFiles.name, `${moved}/%`));
    expect(await runView(r.id)).toMatchObject({ driveFolder: null, driveFolderGone: true });
  });
});
