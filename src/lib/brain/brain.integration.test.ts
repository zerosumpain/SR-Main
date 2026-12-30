/**
 * The records against Postgres: a pass that does nothing leaves no row, a change
 * made through a tool is written before and after, and Hold is read from the table.
 *
 * Excluded from the ordinary merge gate with the other integration tests. Run:
 *   npx vitest run src/lib/brain/brain.integration.test.ts
 */
import { afterAll, describe, expect, it, vi } from 'vitest';
import { desc, eq, inArray, like, sql } from 'drizzle-orm';

vi.mock('$env/dynamic/private', () => ({ env: process.env }));

import { db } from '$lib/db';
import { appSettings, conversations, jkaiAct, jkaiRun, jkaiThink, scheduledCallbacks } from '$lib/db/schema';
import { register, unregister } from '$lib/tools/registry-internal';
import { executeTool } from '$lib/tools/registry';
import { ownerActionPrincipal, unattendedPrincipal } from '$lib/tools/in-process-principal';
import { takeBack } from './acts.server';
import { oneAtATime } from './alone.fixture';
import { HOLD_KEY, isHeld, setHold } from './hold.server';
import { endRun, endThreadRuns, jobRun, loadRuns, pruneRuns, stepRun, withRun, WORKER_GONE } from './runs.server';
import { loadBrain } from './view.server';
import { BRAIN_SECTIONS } from './types';

const PURPOSE = 'brain-itest';
const TITLE = 'itest brain run';
const CALLBACK = 'itest-brain-callback';
const calls: Array<Record<string, unknown>> = [];

register({
  name: 'followup_cancel_itest',
  description: 'test',
  effect: 'mutate',
  confirm: 'never',
  parameters: { type: 'object', properties: { id: { type: 'string' }, apiKey: { type: 'string' }, fail: { type: 'boolean' } } },
  category: 'Test',
  toolset: 'core',
  handler: async (args) => {
    calls.push(args);
    if (args.fail) throw new Error('it broke');
    return { success: true, data: { message: 'Done it' } };
  },
});

await oneAtATime();

// A hold already set in this database is put back afterwards.
const [held] = await db.select().from(appSettings).where(eq(appSettings.key, HOLD_KEY));

const runsTitled = () => db.select().from(jkaiRun).where(like(jkaiRun.title, `${TITLE}%`));
const acts = () => db.select().from(jkaiAct).where(eq(jkaiAct.tool, 'followup_cancel_itest')).orderBy(jkaiAct.id);

afterAll(async () => {
  unregister('followup_cancel_itest');
  await db.delete(jkaiAct).where(inArray(jkaiAct.tool, ['followup_cancel_itest']));
  await db.delete(jkaiRun).where(like(jkaiRun.title, `${TITLE}%`));
  await db.delete(scheduledCallbacks).where(eq(scheduledCallbacks.name, CALLBACK));
  await db.delete(jkaiAct).where(sql`${jkaiAct.args}->>'name' = ${CALLBACK}`);
  await db.delete(appSettings).where(eq(appSettings.key, HOLD_KEY));
  if (held) await db.insert(appSettings).values(held);
});

describe('runs', () => {
  it('writes nothing for a pass that did nothing, and a row for one that did or failed', async () => {
    const name = `${TITLE} job`;
    await jobRun({ name, kind: 'system-scan' }).ended({ outcome: 'ok', summary: 'quiet' });
    await jobRun({ name, kind: 'system-scan' }).ended({ outcome: 'skipped', summary: 'nothing waiting' });
    expect(await runsTitled()).toHaveLength(0);

    await jobRun({ name, kind: 'system-scan' }).ended({ outcome: 'error', summary: 'boom' });
    const [failed] = await runsTitled();
    expect(failed).toMatchObject({ state: 'failed', process: name, station: 'think', error: 'boom' });

    const said = jobRun({ name: `${name} said`, kind: 'system-scan' });
    await said.started();
    const open = (await runsTitled()).find((r) => r.title === `${name} said`)!;
    expect(open).toMatchObject({ state: 'running', endedAt: null });
    await said.ended({ outcome: 'ok', summary: 'x' });
    expect((await runsTitled()).find((r) => r.title === `${name} said`)).toMatchObject({ state: 'done', detail: 'Nothing came of it' });
  });

  it('leaves no row when a job began and found nothing to do, and none for one that speaks after its pass ended', async () => {
    const before = (await db.select().from(jkaiRun).where(eq(jkaiRun.process, 'page-checks'))).length;
    const checks = async () => (await db.select().from(jkaiRun).where(eq(jkaiRun.process, 'page-checks'))).length - before;
    const nothing = jobRun({ name: 'home-check', kind: 'system-scan' });
    await nothing.started();
    expect(await checks()).toBe(1);
    await nothing.ended({ outcome: 'ok', summary: 'x', details: { diary: { asked: 0 }, claims: { asked: 0 } } });
    expect(await checks()).toBe(0);
    await nothing.started();
    expect(await checks()).toBe(0);

    const skipped = jobRun({ name: `${TITLE} skipped`, kind: 'system-scan' });
    await skipped.started();
    await skipped.ended({ outcome: 'skipped', summary: 'no question due' });
    expect((await runsTitled()).some((r) => r.title === `${TITLE} skipped`)).toBe(false);
  });

  it('ends a run whose work fails, and reads one with a passed lease as stopped', async () => {
    await expect(withRun({ process: 'thinking', title: `${TITLE} threw` }, async () => { throw new Error('no'); }, () => ({}))).rejects.toThrow('no');
    expect((await runsTitled()).find((r) => r.title === `${TITLE} threw`)).toMatchObject({ state: 'failed', station: 'think' });

    await withRun({ process: 'thinking', title: `${TITLE} gone` }, async (run) => run.step({ detail: 'half way', stepNo: 1, steps: 2 }), () => ({ state: 'waiting' }));
    const waiting = (await runsTitled()).find((r) => r.title === `${TITLE} gone`)!;
    expect(waiting).toMatchObject({ state: 'waiting', endedAt: null, stepNo: 1, steps: 2 });
    await stepRun(waiting.id);
    await db.update(jkaiRun).set({ aliveUntil: new Date(Date.now() - 1000) }).where(eq(jkaiRun.id, waiting.id));
    const read = (await loadRuns(new Date(Date.now() - 60_000))).find((r) => r.id === waiting.id)!;
    expect(read).toMatchObject({ state: 'stopped', detail: WORKER_GONE, step: [1, 2] });

    await db.update(jkaiRun).set({ startedAt: new Date(Date.now() - 61 * 86_400_000) }).where(eq(jkaiRun.id, waiting.id));
    await endRun(waiting.id);
    await pruneRuns();
    expect((await runsTitled()).some((r) => r.id === waiting.id)).toBe(false);
  });
});

describe('a thread that is deleted', () => {
  it('ends the work it was waiting on, and leaves what had already ended', async () => {
    const [thread] = await db.insert(conversations).values({ title: TITLE }).returning({ id: conversations.id });
    const id = (n: string) => `itest-brain-think-${n}`;
    await db.insert(jkaiThink).values([
      { id: id('open'), conversationId: thread.id, status: 'waiting', state: {} },
      { id: id('over'), conversationId: thread.id, status: 'done', state: {} },
    ]);
    const row = { process: 'thinks', station: 'think', title: `${TITLE} thread` };
    await db.insert(jkaiRun).values([
      { ...row, id: id('open'), state: 'waiting' },
      { ...row, id: id('over'), state: 'done', endedAt: new Date() },
      { ...row, id: id('other'), state: 'waiting' },
    ]);
    await endThreadRuns([thread.id]);
    await db.delete(conversations).where(eq(conversations.id, thread.id));
    const states = Object.fromEntries((await runsTitled()).map((r) => [r.id, r.state]));
    expect(states).toMatchObject({ [id('open')]: 'stopped', [id('over')]: 'done', [id('other')]: 'waiting' });
  });
});

describe('acts', () => {
  it('writes a change before and after, without secrets, and a failure as failed', async () => {
    const principal = ownerActionPrincipal(PURPOSE);
    await executeTool('followup_cancel_itest', { id: '1', apiKey: 'sk-secret' }, { emit: () => {}, principal, brain: { planId: 'p1' } });
    expect((await executeTool('followup_cancel_itest', { fail: true }, { emit: () => {}, principal })).success).toBe(false);
    const [first, second] = await acts();
    expect(first).toMatchObject({ effect: 'mutate', via: 'session', attended: true, planId: 'p1', state: 'done', said: 'Done it', args: { id: '1', apiKey: '[removed]' } });
    expect(second).toMatchObject({ state: 'failed', said: 'it broke' });
  });

  it('runs nothing for an unattended caller when it cannot be written down', async () => {
    const before = calls.length;
    const insert = vi.spyOn(db, 'insert').mockImplementation(() => {
      throw new Error('no table');
    });
    const quiet = vi.spyOn(console, 'error').mockImplementation(() => {});
    const unattended = await executeTool('followup_cancel_itest', { id: '2' }, { emit: () => {}, principal: unattendedPrincipal(PURPOSE, ['followup_cancel_itest']) });
    expect(unattended.error).toContain('could not be written down');
    expect(calls).toHaveLength(before);
    const attended = await executeTool('followup_cancel_itest', { id: '3' }, { emit: () => {}, principal: ownerActionPrincipal(PURPOSE) });
    expect(attended.success).toBe(true);
    insert.mockRestore();
    quiet.mockRestore();
  });

  it('takes a change back once', async () => {
    const [row] = await db
      .insert(jkaiAct)
      .values({ tool: 'followup_cancel_itest', effect: 'mutate', via: 'service', state: 'done', undo: { tool: 'followup_cancel_itest', args: { id: 'back' }, label: 'Back' } })
      .returning({ id: jkaiAct.id });
    const [a, b] = await Promise.all([takeBack(row.id), takeBack(row.id)]);
    expect([a.ok, b.ok].filter(Boolean)).toHaveLength(1);
    expect(calls.filter((c) => c.id === 'back')).toHaveLength(1);
  });
});

describe('taking back a reminder', () => {
  const ctx = () => ({ emit: () => {}, principal: ownerActionPrincipal(PURPOSE) });
  const plan = async (in_seconds: number) => {
    expect(await executeTool('schedule_tool_call_at', { name: CALLBACK, tool_name: 'followup_status', args: {}, in_seconds }, ctx())).toMatchObject({ success: true });
    const [act] = await db.select().from(jkaiAct).where(eq(jkaiAct.tool, 'schedule_tool_call_at')).orderBy(desc(jkaiAct.id)).limit(1);
    return act;
  };
  const status = async () => (await db.select().from(scheduledCallbacks).where(eq(scheduledCallbacks.name, CALLBACK)))[0]?.status;

  it('cancels the one it made, and neither one that has gone off nor a later one of the same name', async () => {
    await db.delete(scheduledCallbacks).where(eq(scheduledCallbacks.name, CALLBACK));
    const first = await plan(86_400);
    expect(await takeBack(first.id)).toEqual({ ok: true, said: 'Taken back.' });
    expect(await status()).toBe('cancelled');

    await db.delete(scheduledCallbacks).where(eq(scheduledCallbacks.name, CALLBACK));
    const second = await plan(86_400);
    await db.update(scheduledCallbacks).set({ status: 'fired' }).where(eq(scheduledCallbacks.name, CALLBACK));
    expect((await takeBack(second.id)).ok).toBe(false);
    expect(await status()).toBe('fired');
    await plan(90_000);
    expect((await takeBack(second.id)).ok).toBe(false);
    expect(await status()).toBe('pending');
  });
});

describe('hold and the view', () => {
  it('reads hold from the table', async () => {
    await setHold(true, 'him');
    expect(await isHeld()).toBe(true);
    await setHold(false, 'him');
    expect(await isHeld()).toBe(false);
  });

  it('reads every section', async () => {
    const view = await loadBrain(BRAIN_SECTIONS);
    for (const section of BRAIN_SECTIONS.filter((s) => s !== 'left')) expect(view[section], section).not.toBeNull();
    expect(view.headline).toBeTruthy();
    expect(view.factory?.counts).toHaveProperty('sense');
  });
});
