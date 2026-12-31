/**
 * The workflows made for an ambition, against Postgres: which count as its own,
 * what is kept of a build, and what becomes of them when he rests, ends or wakes
 * it. SR-Workflows is stood in for at the wire, so the real registry, record and
 * undo run.
 *
 *   npx vitest run src/lib/brain/flows.integration.test.ts
 */
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { eq, inArray, like } from 'drizzle-orm';

const h = vi.hoisted(() => ({
  calls: [] as Array<{ name: string; args: Record<string, unknown>; purpose?: string }>,
  down: false,
  slow: 0,
}));
vi.hoisted(() => {
  process.env.WORKFLOWS_TOOL_INVOKE_URL = 'http://workflows.invalid/invoke';
  process.env.WORKFLOWS_TOOL_INVOKE_TOKEN = 'x'.repeat(40);
});
vi.mock('$env/dynamic/private', () => ({ env: process.env }));
vi.mock('$lib/server/notify', () => ({ notifyOwner: async () => ({ raised: true }) }));
vi.mock('$lib/tools/remote', async (real) => ({
  ...(await real<object>()),
  invokeRemoteTool: async (name: string, args: Record<string, unknown>, ctx?: { principal?: { purpose?: string } }) => {
    h.calls.push({ name, args, purpose: ctx?.principal?.purpose });
    if (h.slow) await new Promise((done) => setTimeout(done, h.slow));
    if (h.down) return { success: false, error: 'The workflow service did not answer.' };
    if (args.prompt === 'ask') return { success: true, data: { status: 'needs_clarification', question: 'Which stool?' } };
    const workflowId = String(args.workflowId ?? made);
    if (name === 'workflow_update_schedule') {
      await db.update(workflowSchedules).set({ enabled: args.enabled === true }).where(eq(workflowSchedules.workflowId, workflowId));
      return { success: true, data: { workflowId, undo: { tool: name, args: { workflowId, enabled: args.enabled !== true, reason: 'Taken back.', hisWords: 'Undo' }, label: 'Put it back' } } };
    }
    return { success: true, data: { workflowId, switchedOn: true, undo: { tool: 'workflow_update_schedule', args: { workflowId, enabled: false, reason: 'Taken back.', hisWords: 'Undo' }, label: 'Switch it off' } } };
  },
}));

import { db } from '$lib/db';
import { jkaiAct, jkaiAmbition, jkaiAmbitionLog, workflowAuditLog, workflowNodes, workflowSchedules, workflows } from '$lib/db/schema';
import { unattendedPrincipal } from '$lib/tools/in-process-principal';
import { executeTool } from '$lib/tools/registry';
import { oneAtATime } from './alone.fixture';
import { answerAsk, flowsCatchUp, loadAmbitionPage, sayAmbition, setAmbitionState, wakeTheRest } from './ambitions.server';
import { STILL_ASK } from './ambitions';
import { stoppedWithIt } from './flows.server';

const TAG = '(itest flows)';
const NAME = 'canvas:itest-flows';
let made = '';
let ambition = '';

async function clear(): Promise<void> {
  const ids = (await db.select({ id: jkaiAmbition.id }).from(jkaiAmbition).where(like(jkaiAmbition.words, `%${TAG}`))).map((a) => a.id);
  if (ids.length) {
    await db.delete(jkaiAct).where(inArray(jkaiAct.ambitionId, ids));
    await db.delete(jkaiAmbition).where(inArray(jkaiAmbition.id, ids));
  }
  await db.delete(workflows).where(like(workflows.name, `${NAME}%`));
}
async function flow(name: string): Promise<string> {
  const [w] = await db.insert(workflows).values({ name: `${NAME}-${name}`, description: `Watch for ${name}`, trigger: { type: 'cron' } }).returning({ id: workflows.id });
  await db.insert(workflowSchedules).values({ workflowId: w.id, type: 'cron', config: { expression: '0 8 * * *' }, enabled: true });
  return w.id;
}
const build = (args: Record<string, unknown>) =>
  executeTool('workflow_generate', args, { emit: () => {}, principal: unattendedPrincipal('jkai-plan', ['workflow_generate'], 'heartbeat'), principalId: 'owner', brain: { ambitionId: ambition } });
const page = async () => (await loadAmbitionPage(ambition))!;
const isOn = async (id: string) => (await db.select().from(workflowSchedules).where(eq(workflowSchedules.workflowId, id)))[0].enabled;
const log = async () => (await db.select().from(jkaiAmbitionLog).where(eq(jkaiAmbitionLog.ambitionId, ambition)).orderBy(jkaiAmbitionLog.id)).map((r) => r.text);

await clear();
await oneAtATime();
afterAll(clear);
beforeEach(async () => {
  await clear();
  h.down = false;
  h.slow = 0;
  made = await flow('stools');
  ambition = (await sayAmbition(`Play a whole piece on the piano ${TAG}`)).id;
  h.calls = [];
});

describe('workflows made for an ambition', () => {
  it('counts one a plan of its own built, and keeps the way to take it back out of the answer', async () => {
    const r = await build({ prompt: 'Watch for a stool' });
    expect(r.data).toEqual({ workflowId: made, switchedOn: true });
    const [act] = await db.select().from(jkaiAct).where(eq(jkaiAct.ambitionId, ambition));
    expect(act).toMatchObject({ workflowId: made, undo: { label: 'Switch it off' } });
    expect((await page()).flows).toMatchObject([{ id: made, title: 'Watch for stools', on: true, when: 'Every day at 08:00', wrong: false, href: '/jkai/canvas/itest-flows-stools' }]);
  });

  it('does not count one that was there before and was only changed', async () => {
    await build({ prompt: 'Look at noon instead', workflowId: await flow('older') });
    expect((await page()).flows).toEqual([]);
  });

  it('stops it when he rests the ambition, and starts it again when he wakes it', async () => {
    await build({ prompt: 'Watch for a stool' });
    const other = await flow('older');
    await setAmbitionState(ambition, 'resting');
    expect(await isOn(made)).toBe(false);
    expect(await isOn(other)).toBe(true);
    const line = (await page()).log.find((l) => l.text === 'Switched off with it: Watch for stools');
    expect(line?.undo).toBeTypeOf('number');
    await setAmbitionState(ambition, 'active');
    expect(await isOn(made)).toBe(true);
    expect((await log()).at(-1)).toBe('Switched back on with it: Watch for stools');
    // Once back, resting and waking again starts from the new stop, not the old one.
    await setAmbitionState(ambition, 'resting');
    await setAmbitionState(ambition, 'active');
    expect(h.calls.filter((c) => c.name === 'workflow_update_schedule')).toHaveLength(4);
  });

  it('leaves one he had switched off himself alone, both ways', async () => {
    await build({ prompt: 'Watch for a stool' });
    await db.update(workflowSchedules).set({ enabled: false }).where(eq(workflowSchedules.workflowId, made));
    h.calls = [];
    await setAmbitionState(ambition, 'resting');
    await setAmbitionState(ambition, 'active');
    expect(h.calls).toEqual([]);
    expect(await isOn(made)).toBe(false);
  });

  it('ends the ambition as he asked even when the service is down, and says what is still running', async () => {
    await build({ prompt: 'Watch for a stool' });
    h.down = true;
    expect((await setAmbitionState(ambition, 'dropped')).state).toBe('dropped');
    expect((await log()).at(-1)).toBe('I could not switch this off, so it is still running: Watch for stools');
  });

  it('brings back what resting stopped even when he dropped it in between, but not one he has changed since', async () => {
    await build({ prompt: 'Watch for a stool' });
    await setAmbitionState(ambition, 'resting');
    await setAmbitionState(ambition, 'dropped');
    await setAmbitionState(ambition, 'active');
    expect(await isOn(made)).toBe(true);
    await setAmbitionState(ambition, 'resting');
    await db.insert(workflowAuditLog).values({ workflowId: made, entity: 'trigger', action: 'update', at: new Date(Date.now() + 60_000) });
    await setAmbitionState(ambition, 'active');
    expect(await isOn(made)).toBe(false);
    expect((await log()).at(-1)).toBe('Left as it is, because when it runs has been changed since: Watch for stools');
  });

  it('does not keep him waiting for a slow service, and does his presses in order', async () => {
    await build({ prompt: 'Watch for a stool' });
    h.slow = 300;
    const rest = setAmbitionState(ambition, 'resting');
    await new Promise((done) => setTimeout(done, 100));
    const wake = setAmbitionState(ambition, 'active');
    await Promise.all([rest, wake]);
    expect(await isOn(made)).toBe(true);
    expect(await stoppedWithIt(made)).toBe(false);
  });

  it('stops one whose build finished after he had rested the ambition', async () => {
    await setAmbitionState(ambition, 'resting');
    await build({ prompt: 'Watch for a stool' });
    expect(await stoppedWithIt(made)).toBe(true);
    await flowsCatchUp(ambition, made);
    expect(await isOn(made)).toBe(false);
  });

  it('lets them run on when it rested by itself, until he says he does not want it', async () => {
    await build({ prompt: 'Watch for a stool' });
    const asks = [{ ...STILL_ASK, state: 'him' as const, at: new Date().toISOString() }];
    await db.update(jkaiAmbition).set({ state: 'resting', under: { asks } }).where(eq(jkaiAmbition.id, ambition));
    await flowsCatchUp(ambition, made);
    expect(await isOn(made)).toBe(true);
    expect(await stoppedWithIt(made)).toBe(false);
    await answerAsk(ambition, STILL_ASK.id, 'No');
    expect(await isOn(made)).toBe(false);
  });

  it('says one that a message starts is still running, since it cannot be stopped from here', async () => {
    await build({ prompt: 'Answer me when I say stools' });
    await db.delete(workflowSchedules).where(eq(workflowSchedules.workflowId, made));
    await db.insert(workflowNodes).values({ workflowId: made, type: 'whatsapp-trigger', label: 'Start', config: { keyword: 'stools' }, position: { x: 0, y: 0 } });
    expect((await page()).flows).toMatchObject([{ on: true, when: 'When a WhatsApp message says “stools”' }]);
    await setAmbitionState(ambition, 'resting');
    expect((await log()).at(-1)).toMatch(/^I could not switch this off, so it is still running: Watch for stools\. When a WhatsApp message says “stools”, and that can only be switched off on its own page$/);
  });

  it('does not count a build that only came back with a question as done', async () => {
    const r = await build({ prompt: 'ask' });
    expect(r.success).toBe(true);
    const [act] = await db.select().from(jkaiAct).where(eq(jkaiAct.ambitionId, ambition));
    expect(act.state).toBe('failed');
  });

  it('stops only the one just built, not one he has put back since he rested it', async () => {
    await build({ prompt: 'Watch for a stool' });
    await setAmbitionState(ambition, 'resting');
    await db.update(workflowSchedules).set({ enabled: true }).where(eq(workflowSchedules.workflowId, made));
    const first = made;
    made = await flow('benches');
    await build({ prompt: 'Watch for a bench' });
    await flowsCatchUp(ambition, made);
    expect([await isOn(first), await isOn(made)]).toEqual([true, false]);
  });

  it('finishes waking what a restart cut short, and tries nothing twice by itself', async () => {
    await build({ prompt: 'Watch for a stool' });
    await setAmbitionState(ambition, 'resting');
    await db.update(jkaiAmbition).set({ state: 'active' }).where(eq(jkaiAmbition.id, ambition));
    h.down = true;
    await wakeTheRest();
    expect((await log()).at(-1)).toMatch(/^I could not switch this back on/);
    h.down = false;
    await wakeTheRest();
    expect(await isOn(made)).toBe(false);
    await setAmbitionState(ambition, 'resting');
    await setAmbitionState(ambition, 'active');
    expect(await isOn(made)).toBe(true);
  });
});
