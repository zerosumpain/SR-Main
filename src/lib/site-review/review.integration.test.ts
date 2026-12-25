import { ideaSlug } from '$lib/daydream/idea-href';
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { eq, like } from 'drizzle-orm';

// The whole daily job against an isolated local database. Faked: both models,
// GitHub and the visit counter (busy enough that each page is its own review,
// even in an empty database). Every row it writes and reads back is real.
const mock = vi.hoisted(() => ({ replies: [] as string[], create: vi.fn(), prompts: [] as string[] }));
vi.mock('$env/dynamic/private', () => ({ env: process.env }));
vi.mock('$lib/llm/client', () => ({ getLLMClient: async () => ({ client: { chat: { completions: { create: mock.create } } }, model: 'stub' }) }));
vi.mock('$lib/llm/tool-loop', () => ({
  runToolLoop: async (o: { messages: Array<{ content: string }>; execute: (c: { name: string; args: Record<string, unknown> }) => Promise<string> }) => {
    mock.prompts.push(o.messages[0].content);
    await o.execute({ name: 'read_file', args: { repo: 'SR-Main', path: 'src/a.ts' } });
    return { reply: mock.replies.shift() ?? '', usage: { prompt: 1, completion: 1 } };
  },
}));
vi.mock('$lib/server/models/workload-settings', () => ({ resolveChatTurnModel: async () => ({ provider: 'openrouter', modelId: 'stub' }) }));
vi.mock('$lib/daydream/model', () => ({ resolveDaydreamModel: async () => ({ provider: 'openrouter', modelId: 'stub' }) }));
vi.mock('$lib/umami/client', () => ({ getUmami: () => ({ getTopPaths: async () => ['/releases', '/news', '/drive'].map((path) => ({ path, views: 40 })) }) }));
vi.mock('./code.server', () => ({ codeReader: () => ({ list: async () => '', find: async () => '', read: async () => 'code' }) }));

import { db } from '$lib/db';
import { appSettings, datastoreRecords, daydreamThoughts } from '$lib/db/schema';
import { readSolve } from '$lib/daydream/act/solution';
import { runSolution } from '$lib/daydream/act/solution.server';
import { getSetting, setSetting } from '$lib/server/models/settings';
import { setHandoff } from '$lib/selfimprove/backlog';
import { ensureSystemCollections } from '$lib/selfimprove/seed-apis';
import { backlogPorts } from './backlog-ports.server';
import { askFor, dropItem, moveItem, queueItem } from './queue.server';
import { checkOneShipped, letGo, loadReviewState, reviewedToday, runSiteReview } from './review.server';

const database = process.env.DATABASE_URL ?? '';
const enabled = /(?:127\.0\.0\.1|localhost):15445\//.test(database)
  || (process.env.GITHUB_ACTIONS === 'true' && process.env.DAYDREAM_COMMISSION_TESTS === '1'
    && /(?:127\.0\.0\.1|localhost):5432\/strange_rambling$/.test(database));

const KEY = 'site_review.state';
const RUN = randomUUID().slice(0, 8);
const NOW = new Date();
const later = (days: number) => new Date(NOW.getTime() + days * 86_400_000);
const idea = (name: string) => ({ title: `Integration ${RUN} ${name}`, pattern: 'by_hand', problem: 'He asked twice which changes were not live yet.', facts: ['S1'], change: 'The page lists merged changes that have not gone live.', page: '/releases', repo: 'SR-Main', size: 'small', smallest: 'One line for each app.', measure: { what: 'Sessions asking what is not live', now: 2, target: 0 } });
const review = (names: string[], keep: number | null) => {
  mock.replies = [JSON.stringify({ ideas: names.map(idea) }), JSON.stringify({ verdicts: names.map((_, i) => ({ idea: i + 1, verdict: i === keep ? 'keep' : 'kill', worth: i === keep ? 5 : 2, why: 'because' })) })];
};
const note = async (id: string) => (await db.select().from(daydreamThoughts).where(eq(daydreamThoughts.id, id)))[0];
let before: unknown;
let slug = '';
const asked: string[] = [];

describe.skipIf(!enabled)('the daily review, from choosing a page to whether it worked', () => {
  beforeAll(async () => {
    // The backlog's own collection: production has it, an empty database does not.
    await ensureSystemCollections();
    before = await getSetting(KEY);
    await setSetting(KEY, { last: {}, runs: [] });
  });
  afterAll(async () => {
    await db.delete(daydreamThoughts).where(like(daydreamThoughts.title, `Integration ${RUN}%`));
    for (const key of [slug, ...asked].filter(Boolean)) await db.delete(datastoreRecords).where(eq(datastoreRecords.key, key));
    if (before == null) await db.delete(appSettings).where(eq(appSettings.key, KEY));
    else await setSetting(KEY, before);
  });

  it('keeps the best survivor as one silent note, and counts the day as done', async () => {
    review(['A', 'B'], 1);
    const { run, skipped } = await runSiteReview({ now: NOW, force: '/releases' });
    expect(skipped).toBeUndefined();
    expect(run!.ideas.map((i) => [i.title, i.shown])).toEqual([[idea('B').title, true], [idea('A').title, false]]);
    const row = await note(run!.ideas[0].noteId!);
    expect(row).toMatchObject({ kind: 'think_build', status: 'suppressed', channel: 'silent', suppressedReason: 'feed_only: site idea', feedback: null, deliveredAt: null });
    expect(readSolve(row.proposedActions)?.plan).toMatchObject({ kind: 'build', site: { repo: 'SR-Main', page: '/releases' } });
    expect(reviewedToday(await loadReviewState(), NOW)).toBe(true);
    expect(reviewedToday(await loadReviewState(), later(1))).toBe(false);
  });

  it('queues his yes, follows it live, and judges it once after thirty days', async () => {
    const id = (await loadReviewState()).runs[0].ideas[0].noteId!;
    expect(await runSolution(id, backlogPorts, NOW)).toMatchObject({ ok: true, message: 'In the queue for Claude Code, in SR-Main.' });
    slug = ideaSlug(readSolve((await note(id)).proposedActions)!.stored.done!.href!)!;
    expect((await queueItem(slug))?.handoff).toMatchObject({ state: 'queued', repo: 'SR-Main', noteId: id });
    for (const change of [{ state: 'building' as const }, { state: 'ready' as const, link: 'http://preview.test/', prUrl: 'https://github.com/zerosumpain/SR-Main/pull/1' }, { state: 'live' as const }]) expect((await moveItem(slug, change, NOW)).ok).toBe(true);

    mock.create.mockResolvedValue({ choices: [{ message: { content: '{"result":"partly","now":"1","why":"He asked once."}' } }] });
    const h = (await queueItem(slug))!.handoff;
    // Any other item due in this database would be judged first: only this one may be.
    await setHandoff(slug, { ...h, liveAt: later(-400).toISOString() });
    expect(await checkOneShipped(NOW)).toBe(`${idea('B').title}: partly`);
    expect((await queueItem(slug))?.handoff.worked).toMatchObject({ result: 'partly', now: '1', why: 'He asked once.' });
  });

  it('tells the next review what he answered, and lets an unanswered idea go after a fortnight', async () => {
    mock.prompts.length = 0;
    review(['C'], 0);
    const { run } = await runSiteReview({ now: later(1), force: '/news' });
    expect(mock.prompts[0]).toContain(`${idea('B').title} (`);
    expect(mock.prompts[0]).toContain(`${idea('A').title} (rejected in review`);
    const id = run!.ideas[0].noteId!;
    await letGo(later(10));
    expect((await note(id)).status).toBe('suppressed');
    await letGo(later(20));
    expect(await note(id)).toMatchObject({ status: 'expired', feedback: null });
  });

  it('puts what he asks for straight in line, once, and never drops his words', async () => {
    const text = `Integration ${RUN} ask\nThe /news page should say when it was read.`;
    const first = await askFor({ text, from: 'on the site' }, NOW);
    expect(first).toMatchObject({ ok: true, title: `Integration ${RUN} ask`, already: false });
    if (!first.ok) return;
    asked.push(first.slug);
    expect(await queueItem(first.slug)).toMatchObject({ detail: text, handoff: { state: 'queued' } });
    expect(await askFor({ text, from: 'on the site' }, NOW)).toMatchObject({ slug: first.slug, already: true });
    const other = await askFor({ text: `${text} And who by.`, from: 'on the site' }, NOW);
    expect(other).toMatchObject({ ok: true, already: false });
    if (other.ok) asked.push(other.slug);
    expect(new Set(asked).size).toBe(2);
    expect(await askFor({ text: `${text} And who by.`, from: 'on the site' }, later(1))).toMatchObject({ slug: asked[1], already: true });
    // Asked for again, now: the item that was waiting starts, and there is still one of it.
    expect((await queueItem(asked[1]))?.handoff.startAt ?? null).toBeNull();
    expect(await askFor({ text: `${text} And who by.`, from: 'on the site', start: true }, later(1))).toMatchObject({ slug: asked[1], already: true, started: true });
    expect((await queueItem(asked[1]))?.handoff.startAt).toBe(later(1).toISOString());
    const now = await askFor({ text: `${text} Today.`, from: 'on the site', start: true, at: { repo: 'SR-Main', page: '/projects/x/' } }, later(1));
    expect(now).toMatchObject({ ok: true, already: false, started: true });
    if (now.ok) {
      expect((await queueItem(now.slug))?.handoff).toMatchObject({ state: 'queued', repo: 'SR-Main', startAt: later(1).toISOString() });
      expect(await dropItem(now.slug)).toBeDefined();
      asked.push(now.slug);
    }
    // Changing his mind takes it out of line, and asking again puts it back in.
    expect(await dropItem(asked[0])).toEqual({ ok: true });
    expect(await queueItem(asked[0])).toBeNull();
    const again = await askFor({ text, from: 'on the site' }, later(2));
    expect(again).toMatchObject({ ok: true, already: false });
    if (again.ok) asked.push(again.slug);
    expect((await queueItem(asked[3]))?.detail).toBe(text);
  });

  it('does not use up a page’s turn when the review fails', async () => {
    mock.replies = ['not json'];
    const { run } = await runSiteReview({ now: later(2), force: '/drive' });
    expect(run!.error).toBeTruthy();
    expect((await loadReviewState()).last['/drive']).toBeUndefined();
  });
});
