/**
 * A lead's way to the engine and back, against a real database. The engine and his phone are stood in for.
 * Excluded from the merge gate. Self-cleaning: every row it writes has the prefix below.
 *   npx vitest run src/lib/daydream/proposals/proposals.integration.test.ts
 */
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { eq, like } from 'drizzle-orm';

const h = vi.hoisted(() => ({ run: {} as Record<string, unknown>, sent: [] as Array<{ title: string; body: string }>, posted: [] as Array<{ ref: string; lead: { body: string }; ambition?: string }>, deleted: [] as string[], down: false }));
vi.mock('$lib/server/extracted-app', () => ({
  postToExtracted: vi.fn(async (_a: string, _p: string, body: (typeof h.posted)[number]) => { h.posted.push(body); return { threadId: 'thread-1', status: 'queued', steps: [{ title: 'Find the real question', status: 'todo' }] }; }),
  getFromExtracted: vi.fn(async () => { if (h.down) throw new Error('down'); return h.run; }),
  deleteFromExtracted: vi.fn(async (_a: string, p: string) => { h.deleted.push(p); return {}; }),
}));
vi.mock('$lib/server/notify', () => ({ notifyOwner: vi.fn(async (n: (typeof h.sent)[number]) => { h.sent.push(n); return { raised: true }; }) }));
import { db } from '$lib/db';
import { daydreamThoughts, jkaiAct } from '$lib/db/schema';
import { PAGE_REASON, withCheck } from '../second-look';
import { registerEntries } from '../register';
import { loadRegister } from '../register.server';
import { LEAD_REASON, readThinking } from './proposal';
import { proposal } from './proposal.fixture';
import { askFor, begin, callOff, creditTaken, letGoLately, loadLeads, lookIn, takeStep, toLead } from './proposals.server';

const PREFIX = 'itest_prop';
const ID = `${PREFIX}-1`;
const now = new Date();
const settled = { ...proposal, verdict: 'propose' };
const row = async () => (await db.select().from(daydreamThoughts).where(eq(daydreamThoughts.id, ID)))[0];
const lead = async () => (await loadLeads(now)).find((r) => r.id === ID)!;
const state = async () => readThinking((await row()).proposedActions);
const clean = () => db.delete(daydreamThoughts).where(like(daydreamThoughts.dedupeKey, `${PREFIX}%`));
beforeEach(async () => {
  Object.assign(h, { run: { threadId: 'thread-1', status: 'running', steps: [{ title: 'A', status: 'doing' }], question: 'Q?' }, sent: [], posted: [], deleted: [], down: false });
  await clean();
  await db.insert(daydreamThoughts).values({ id: ID, kind: 'think_suggest', title: 'A bike and a policy', explanation: 'x', narrative: 'They go together.\n\nNext: Set a reminder', dedupeKey: ID, status: 'suppressed', suppressedReason: LEAD_REASON, proposedActions: [{ kind: 'reminder', label: 'Remind me', payload: '{"kind":"reminder"}' }] });
});
afterAll(clean);

describe('a lead', () => {
  it('says which ambition it is for, when it is for one', async () => {
    await begin(await lead(), now);
    await db.update(daydreamThoughts).set({ ambitionId: 'a1' }).where(eq(daydreamThoughts.id, ID));
    await begin(await lead(), now);
    expect(h.posted.map((p) => p.ambition)).toEqual([undefined, 'a1']);
  });

  it('goes over with its words and comes back as the note', async () => {
    await begin(await lead(), now);
    expect(h.posted[0]).toMatchObject({ ref: ID, lead: { body: 'They go together.', next: 'Set a reminder' } });
    expect(await lookIn(await lead(), now)).toEqual({ came: 'going', rang: false });
    expect(await state()).toMatchObject({ state: 'thinking', question: 'Q?', steps: [{ title: 'A', status: 'doing' }] });
    h.run = { threadId: 'thread-1', status: 'done', settled };
    expect((await lookIn(await lead(), now)).came).toBe('ready');
    const r = await row();
    expect(r.title).toBe(proposal.title);
    expect(r.narrative).toContain('Against it:');
    expect((r.proposedActions as Array<{ kind: string }>).map((a) => a.kind)).toEqual(['thinking']);
    expect(r.relevantUntil?.toISOString().slice(0, 7)).toBe('2027-01');
    expect(await state()).toMatchObject({ state: 'ready', lead: { title: 'A bike and a policy', body: 'They go together.\n\nIt suggested: Set a reminder' } });
  });
  it('is dropped without a word when it is not worth it, and he can see that it was', async () => {
    await begin(await lead(), now);
    h.run = { threadId: 'thread-1', status: 'done', settled: { verdict: 'drop', why: 'It changes nothing.' } };
    expect((await lookIn(await lead(), now)).came).toBe('left');
    expect(h.sent).toEqual([]);
    expect(await lead()).toBeUndefined();
    expect((await letGoLately(new Date())).find((g) => g.id === ID)).toMatchObject({ why: 'It changes nothing.' });
  });
  it('the second look let onto the page stays there, says to leave it, and does not ring', async () => {
    await db.update(daydreamThoughts).set({ suppressedReason: PAGE_REASON, proposedActions: withCheck((await row()).proposedActions, { went: 'page', why: 'Not settled.' }) }).where(eq(daydreamThoughts.id, ID));
    await begin(await lead(), now);
    h.run = { threadId: 'thread-1', status: 'done', settled: { verdict: 'drop', why: 'It changes nothing.' } };
    expect(await lookIn(await lead(), now)).toEqual({ came: 'left', rang: false });
    expect(h.sent).toEqual([]);
    expect(toLead(await lead(), now).thinking).toMatchObject({ state: 'leave', why: 'It changes nothing.' });
    expect((await letGoLately(new Date())).find((g) => g.id === ID)).toBeUndefined();
  });
  it('he asked about stays, and says to leave it; a proposal he asked for always rings', async () => {
    await askFor(ID, now);
    expect(toLead(await lead(), now).thinking).toMatchObject({ state: 'asked', by: 'john' });
    await begin(await lead(), now);
    h.run = { threadId: 'thread-1', status: 'done', settled: { verdict: 'drop', why: 'It changes nothing.' } };
    await lookIn(await lead(), now);
    expect(toLead(await lead(), now).thinking).toMatchObject({ state: 'leave' });
    await askFor(ID, now);
    await begin(await lead(), now);
    h.run = { threadId: 'thread-1', status: 'done', settled };
    expect(await lookIn(await lead(), now)).toEqual({ came: 'ready', rang: true });
    expect(h.sent).toMatchObject([{ title: proposal.title, body: proposal.recommendation }]);
    expect((await row()).status).toBe('delivered');
  });
  it('waits out a short silence from the engine, and says so after a long one or an answer it cannot read', async () => {
    await begin(await lead(), now);
    h.down = true;
    expect((await lookIn(await lead(), now)).came).toBe('going');
    expect((await lookIn(await lead(), new Date(now.getTime() + 7 * 3_600_000))).came).toBe('failed');
    h.down = false;
    await askFor(ID, now);
    await begin(await lead(), now);
    h.run = { threadId: 'thread-1', status: 'done', settled: { verdict: 'propose', title: 'Half of one' } };
    expect((await lookIn(await lead(), now)).came).toBe('failed');
    expect((await row()).title).toBe('A bike and a policy');
  });
  it('is called off when he stops it, or turns the note down', async () => {
    await begin(await lead(), now);
    await callOff(ID);
    expect(await state()).toBeNull();
    await begin(await lead(), now);
    await db.update(daydreamThoughts).set({ feedback: 'not_useful' }).where(eq(daydreamThoughts.id, ID));
    expect((await lookIn(await lead(), now)).came).toBe('called off');
    expect(h.deleted).toHaveLength(2);
  });
  it('hands jkai only a step that is jkai’s, counts it as a yes, and is in what came of it', async () => {
    await begin(await lead(), now);
    h.run = { threadId: 'thread-1', status: 'done', settled };
    await lookIn(await lead(), now);
    expect(await takeStep(ID, 0)).not.toBeNull();
    expect(await takeStep(ID, 1)).toBeNull();
    // Handing it over is not yet anything done, and offering a plan is not either.
    expect((await row()).feedback).toBeNull();
    const act = { conversationId: 'thread-1', effect: 'mutate', via: 'session', attended: true, state: 'done' };
    await db.insert(jkaiAct).values({ ...act, tool: 'plan_offer' });
    expect(await creditTaken()).toBe(0);
    await db.insert(jkaiAct).values({ ...act, tool: 'apple_calendar_create' });
    expect(await creditTaken()).toBe(1);
    expect((await row()).feedback).toBe('useful');
    await db.delete(jkaiAct).where(eq(jkaiAct.conversationId, 'thread-1'));
    expect((await loadRegister()).filter((e) => e.thoughtId === ID)).toMatchObject([{ kind: 'Handed to jkai', what: 'Send that email', href: '/jkai?c=thread-1' }]);
    expect(registerEntries([{ id: 'x', title: 'x', proposedActions: [] }])).toEqual([]);
  });
});
