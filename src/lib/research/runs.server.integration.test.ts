/** Starting, steering and reading runs against a real database. Nothing here searches, reads a page or calls a model. */
import { afterAll, describe, expect, it, vi } from 'vitest';
import { and, eq, like } from 'drizzle-orm';
import { db } from '$lib/db';
import { entities, factEvidence, facts, relationships, researchDocuments, researchLeads, researchSessions, researchSteps, sources } from '$lib/db/schema';
import { deleteResearchSessionRows } from '$lib/deepdive/delete-session';
import { resumeSession, retireOldInvestigations } from '$lib/deepdive/resume';
import { OLD_ENGINE_GONE, runResearchSync } from '$lib/deepdive/worker';
import { addLinks, askNext, clampEndsAt, clampLimits, controlRun, startRun, wakeRestingRuns } from './runs.server';
import { takeTurns } from './test-lock';
import { graphAbout, runCards, runView, statusSentence } from './view.server';

takeTurns();

const TAG = `run${Math.random().toString(36).slice(2, 10)}`;
const made: string[] = [];

async function start(o: Partial<Parameters<typeof startRun>[0]> = {}) {
  const run = await startRun({ topic: `${TAG} question`, ...o });
  made.push(run.id);
  return run;
}
async function classic(over: Partial<typeof researchSessions.$inferInsert> = {}) {
  const [row] = await db.insert(researchSessions).values({ topic: `${TAG} old`, ...over }).returning();
  made.push(row.id);
  return row;
}
const row = async (id: string) => (await db.select().from(researchSessions).where(eq(researchSessions.id, id)))[0];
const stepsOf = async (id: string) =>
  Object.fromEntries((await db.select().from(researchSteps).where(eq(researchSteps.sessionId, id))).map((s) => [s.key, s.status]));

afterAll(async () => {
  for (const id of made) await db.transaction((tx) => deleteResearchSessionRows(tx, id));
  // Stored pages outlive a run; these addresses carry this test's own tag.
  await db.delete(researchDocuments).where(like(researchDocuments.url, `%${TAG}%`));
});

describe('starting a run', () => {
  it('writes the run, its links and the first steps, and clamps what is asked', async () => {
    const run = await start({
      kind: 'nonsense',
      links: [`https://example.test/${TAG}`, 'javascript:alert(1)'],
      limits: { paidPerRun: 100_000, maxRounds: -4 },
      conversationId: 'thread-1',
    });
    expect(run).toMatchObject({ engine: 'steps', depth: 'investigation', status: 'working', round: 1, kind: 'knowledge', mode: 'once', limits: { paidPerRun: 200, maxRounds: 1 }, conversationId: 'thread-1' });
    const [source] = await db.select().from(sources).where(eq(sources.sessionId, run.id));
    expect(source).toMatchObject({ number: 1, addedBy: 'added' });
    expect(await stepsOf(run.id)).toEqual({ 'plan:1': 'queued', [`read:${source.id}`]: 'queued' });
  });

  it('gives a standing run an end and a gap between rounds', async () => {
    const run = await start({ mode: 'standing', cadenceHours: 0 });
    expect(run.cadenceHours).toBe(1);
    expect(run.endsAt!.getTime()).toBeGreaterThan(Date.now() + 29 * 86_400_000);
    expect(clampEndsAt('2000-01-01').getTime()).toBeGreaterThan(Date.now());
    expect(clampLimits({ paidPerDay: 'lots' })).toEqual({});
  });

  it('refuses a Drive file for anyone but the owner, and an empty question', async () => {
    await expect(startRun({ topic: 'x', driveFileIds: ['f'], principalId: 'u_someone' })).rejects.toThrow(/Only the owner/);
    await expect(startRun({ topic: '  ' })).rejects.toThrow(/question/);
  });
});

describe('stop, pause and resume', () => {
  it('pauses, resumes where it was, then asks it to stop and says so', async () => {
    const run = await start();
    expect(await controlRun(run.id, 'pause')).toMatchObject({ ok: true, status: 'paused' });
    expect(await controlRun(run.id, 'resume')).toMatchObject({ ok: true, status: 'working' });
    expect((await row(run.id)).pauseRequestedAt).toBeNull();
    expect((await stepsOf(run.id))['plan:1']).toBe('queued');

    // With a step in hand, a pause waits for it and says so.
    await db.update(researchSteps).set({ status: 'running', leaseBy: TAG, leaseUntil: new Date(Date.now() + 60_000) }).where(and(eq(researchSteps.sessionId, run.id), eq(researchSteps.key, 'plan:1')));
    expect(await controlRun(run.id, 'pause')).toMatchObject({ ok: true, status: 'pausing' });
    expect((await row(run.id)).status).toBe('working');

    expect(await controlRun(run.id, 'stop')).toMatchObject({ ok: true, status: 'stopping' });
    const stopped = await row(run.id);
    expect(stopped.stopRequestedAt).not.toBeNull();
    expect(stopped.pauseRequestedAt).toBeNull();
    expect((await runView(run.id)).now).toBe('Stopping');
    expect(await controlRun(run.id, 'resume')).toMatchObject({ ok: false });
    await expect(askNext(run.id, 'more?')).rejects.toThrow(/stopping/);

    await db.update(researchSessions).set({ status: 'cancelled', completedAt: new Date() }).where(eq(researchSessions.id, run.id));
    expect(await controlRun(run.id, 'stop')).toMatchObject({ ok: false });
  });

  it('tells the truth about an old run', async () => {
    const brief = await classic({ depth: 'brief', status: 'phase1' });
    expect(await controlRun(brief.id, 'pause')).toMatchObject({ ok: false });
    expect(await controlRun(brief.id, 'stop')).toMatchObject({ ok: true, status: 'cancelled' });
    expect((await row(brief.id)).status).toBe('cancelled');

    const elsewhere = await classic({ depth: 'brief', status: 'phase1', heartbeatAt: new Date() });
    expect(await controlRun(elsewhere.id, 'stop')).toMatchObject({ ok: true, status: 'stopping' });
    expect(await row(elsewhere.id)).toMatchObject({ status: 'phase1' });
  });

  it('never runs or adopts a step run, and closes an old deep run', async () => {
    const run = await start();
    await runResearchSync(run.id);
    expect((await row(run.id)).status).toBe('working');
    expect(await resumeSession(run.id)).toMatchObject({ ok: false });

    const old = await classic({ depth: 'investigation', status: 'paused', createdAt: new Date(Date.now() - 86_400_000) });
    expect(await resumeSession(old.id)).toEqual({ ok: false, reason: OLD_ENGINE_GONE });
    expect(await retireOldInvestigations()).toBeGreaterThanOrEqual(1);
    expect(await row(old.id)).toMatchObject({ status: 'failed', errorMessage: OLD_ENGINE_GONE });
    expect((await row(run.id)).status).toBe('working');

    const started = await classic({ depth: 'investigation' });
    await runResearchSync(started.id);
    expect(await row(started.id)).toMatchObject({ status: 'failed', errorMessage: OLD_ENGINE_GONE });
  });
});

describe('feeding a run', () => {
  it('starts another round for a finished run, once, and not for a paused one', async () => {
    const run = await start();
    await db.update(researchSessions).set({ status: 'complete', completedAt: new Date() }).where(eq(researchSessions.id, run.id));
    const url = `https://example.test/${TAG}/more`;
    expect(await addLinks(run.id, [url, 'not an address'])).toMatchObject({ added: 1, rejected: 1, started: true });
    expect(await row(run.id)).toMatchObject({ status: 'working', round: 2, completedAt: null });
    const steps = await stepsOf(run.id);
    expect(steps['plan:1']).toBe('skipped');
    expect(steps['plan:2']).toBe('queued');
    expect(await addLinks(run.id, [url])).toMatchObject({ added: 0, already: 1, started: false });

    await controlRun(run.id, 'pause');
    expect(await askNext(run.id, 'And what about cost?')).toMatchObject({ started: false });
    const [lead] = await db.select().from(researchLeads).where(eq(researchLeads.sessionId, run.id));
    expect(lead).toMatchObject({ query: 'And what about cost?', status: 'queued', originDetail: 'Asked by you' });
  });

  it('wakes a resting run when its time comes', async () => {
    const run = await start({ mode: 'standing' });
    await db.update(researchSessions).set({ status: 'resting', nextRoundAt: new Date(Date.now() - 1000) }).where(eq(researchSessions.id, run.id));
    expect(await wakeRestingRuns()).toBeGreaterThanOrEqual(1);
    expect(await row(run.id)).toMatchObject({ status: 'working', round: 2, nextRoundAt: null });
  });

  it('refuses to add to an old run', async () => {
    const old = await classic({ depth: 'brief', status: 'complete' });
    await expect(addLinks(old.id, ['https://example.test/x'])).rejects.toThrow(/old engine/);
    await expect(askNext(old.id, 'more?')).rejects.toThrow(/old engine/);
  });
});

describe('what a run looks like', () => {
  it('says where it is in words', () => {
    const now = new Date('2026-12-30T12:00:00Z');
    const base = { sources: 14, findings: 6, newSources: 3, seenAt: new Date('2026-12-29T09:00:00Z') };
    expect(statusSentence({ status: 'complete', ...base }, now)).toBe('14 sources, 3 new since Tuesday');
    expect(statusSentence({ status: 'working', ...base, newSources: 0, seenAt: null }, now)).toBe('Working: 14 sources, 6 findings');
    expect(statusSentence({ status: 'cancelled', sources: 0, findings: 0, newSources: 0, seenAt: null }, now)).toBe('Stopped early. No sources yet');
  });

  it('shows findings with their quotes, counts everything, and leaves dismissed ones out of the count', async () => {
    const run = await start({ links: [`https://example.test/${TAG}/graph`] });
    const [source] = await db.select().from(sources).where(eq(sources.sessionId, run.id));
    const many = Array.from({ length: 90 }, (_, i) => ({ sessionId: run.id, url: `https://example.test/${TAG}/s${i}`, phase: 1, number: i + 2 }));
    await db.insert(sources).values(many);
    const [kept, gone] = await db
      .insert(facts)
      .values([
        { sessionId: run.id, sourceId: source.id, content: 'The bridge opened in May.', standing: 'single' },
        { sessionId: run.id, sourceId: source.id, content: 'Thrown away.', dismissedAt: new Date() },
      ])
      .returning();
    await db.insert(factEvidence).values({ sessionId: run.id, factId: kept.id, sourceId: source.id, quote: 'opened in May' });
    const [a, b] = await db
      .insert(entities)
      .values([{ sessionId: run.id, name: 'Harbour Trust', type: 'organisation' }, { sessionId: run.id, name: 'Quay', type: 'location' }])
      .returning();
    await db.insert(relationships).values({ sessionId: run.id, fromEntityId: a.id, toEntityId: b.id, relationshipType: 'runs_the', sentiment: 'neutral' });

    const view = await runView(run.id);
    expect(view.counts).toMatchObject({ sources: 91, findings: 1 });
    expect(view.sources).toHaveLength(91);
    expect(view.findings.find((f) => f.id === kept.id)?.evidence).toEqual([{ sourceId: source.id, number: 1, stance: 'supports', quote: 'opened in May' }]);
    expect(view.findings.find((f) => f.id === gone.id)?.dismissed).toBe(true);
    expect(view.live).toBe(true);

    const [card] = await runCards({ ids: [run.id] });
    expect(card).toMatchObject({ sources: 91, findings: 1, href: `/research/${run.id}` });
    expect(await runCards({ q: `${TAG} 100%_nothing` })).toEqual([]);

    const session = await row(run.id);
    const whole = await graphAbout(session, `research:${run.id}`, { level: 'owner', own: 'owner' });
    expect(whole?.thing?.kind).toBe('research');
    expect(whole?.ties.map((t) => t.label)).toEqual(expect.arrayContaining(['Harbour Trust', 'Quay']));
    const name = await graphAbout(session, a.id, { level: 'owner', own: 'owner' });
    expect(name?.ties[0]).toMatchObject({ id: b.id, group: 'place', how: 'runs the' });
    expect(await graphAbout(session, 'no-such-name', { level: 'owner', own: 'owner' })).toBeNull();
    // A member may not reach the owner's run by naming it from their own.
    const theirs = await classic({ principalId: 'u_itest', depth: 'brief', status: 'complete' });
    expect(await graphAbout(theirs, `research:${run.id}`, { level: 'self', own: 'u_itest' })).toBeNull();

    await db.delete(relationships).where(eq(relationships.sessionId, run.id));
  });

  it('pages through the list without repeating or skipping', async () => {
    const a = await classic({ topic: `${TAG} page one`, depth: 'brief', status: 'complete' });
    const b = await classic({ topic: `${TAG} page two`, depth: 'brief', status: 'cancelled' });
    const first = await runCards({ q: `${TAG} page`, limit: 1 });
    const second = await runCards({ q: `${TAG} page`, limit: 1, cursor: `${first[0].createdAt}|${first[0].id}` });
    expect([first[0].id, second[0].id].sort()).toEqual([a.id, b.id].sort());
    expect((await runCards({ q: `${TAG} page`, status: 'live' })).length).toBe(0);
  });
});
