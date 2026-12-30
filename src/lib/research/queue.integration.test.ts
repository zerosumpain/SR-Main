/** The step queue against a real database: what happens when a worker dies, a run is paused, or the money runs out. */
import { afterEach, describe, expect, it } from 'vitest';
import { eq, sql } from 'drizzle-orm';
import { db } from '$lib/db';
import { researchSessions, researchSteps } from '$lib/db/schema';
import { AllowanceSpent, currentStepSpend } from '$lib/context/research-step';
import { claimStep, dropQueued, enqueue, failStep, finishStep, renewStep, reserve } from './queue.server';
import { drain, GiveUp } from './drain.server';

const made: string[] = [];
async function run(over: Partial<typeof researchSessions.$inferInsert> = {}) {
  const [row] = await db.insert(researchSessions).values({ topic: 'itest queue', engine: 'steps', status: 'working', ...over }).returning();
  made.push(row.id);
  return row;
}
const steps = (id: string) => db.select().from(researchSteps).where(eq(researchSteps.sessionId, id));

afterEach(async () => {
  for (const id of made.splice(0)) await db.delete(researchSessions).where(eq(researchSessions.id, id));
});

describe('the step queue', () => {
  it('queues the same work once', async () => {
    const r = await run();
    const step = { sessionId: r.id, kind: 'look' as const, key: 'look:a' };
    expect(await enqueue([step])).toBe(1);
    expect(await enqueue([step])).toBe(0);
  });

  it('gives a dead worker\'s step to the next one, and ignores the dead worker afterwards', async () => {
    const r = await run();
    await enqueue([{ sessionId: r.id, kind: 'look', key: 'a' }]);
    const first = await claimStep('dead', { leaseMs: 60_000 });
    expect(first).not.toBeNull();
    expect(await claimStep('alive')).toBeNull();
    await db.update(researchSteps).set({ leaseUntil: new Date(Date.now() - 1000) }).where(eq(researchSteps.id, first!.id));
    const again = await claimStep('alive');
    expect(again?.id).toBe(first!.id);
    expect(again?.attempts).toBe(2);
    expect(await renewStep(first!, 'dead')).toBe(false);
    expect(await finishStep(first!, 'dead', { status: 'done' })).toBe(false);
    expect(await finishStep(again!, 'alive', { status: 'done' })).toBe(true);
  });

  it('never hands one step to two workers', async () => {
    const r = await run();
    await enqueue([{ sessionId: r.id, kind: 'look', key: 'a' }]);
    const got = await Promise.all(['a', 'b', 'c', 'd'].map((w) => claimStep(w)));
    expect(got.filter(Boolean)).toHaveLength(1);
  });

  it('holds a later stage until the earlier one is finished, even if part of it failed', async () => {
    const r = await run();
    await enqueue([{ sessionId: r.id, kind: 'compare', key: 'c' }, { sessionId: r.id, kind: 'read', key: 'r' }]);
    const read = await claimStep('w');
    expect(read?.kind).toBe('read');
    expect(await claimStep('w2')).toBeNull();
    await failStep(read!, 'w', 'page is gone', { final: true });
    expect((await claimStep('w2'))?.kind).toBe('compare');
  });

  it('does nothing for a run that was paused or stopped', async () => {
    const paused = await run({ pauseRequestedAt: new Date() });
    const stopped = await run({ stopRequestedAt: new Date() });
    const resting = await run({ status: 'resting' });
    await enqueue([paused, stopped, resting].map((r) => ({ sessionId: r.id, kind: 'look' as const, key: 'a' })));
    expect(await claimStep('w')).toBeNull();
    await dropQueued(stopped.id);
    expect((await steps(stopped.id))[0].status).toBe('skipped');
  });

  it('never spends past the ceiling, however many ask at once', async () => {
    const r = await run({ limits: { paidPerRun: 3, paidPerDay: 3 } });
    await enqueue([{ sessionId: r.id, kind: 'look', key: 'a' }, { sessionId: r.id, kind: 'look', key: 'b' }]);
    const [a, b] = [(await claimStep('1'))!, (await claimStep('2'))!];
    const got = await Promise.all(Array.from({ length: 8 }, (_, i) => reserve(i % 2 ? a : b, 'paid')));
    expect(got.filter(Boolean)).toHaveLength(3);
  });

  it('drains a run in order, retries a failure, gives up when told, and waits when the allowance is gone', async () => {
    const r = await run();
    await enqueue([
      { sessionId: r.id, kind: 'read', key: 'ok' },
      { sessionId: r.id, kind: 'look', key: 'hopeless' },
      { sessionId: r.id, kind: 'extract', key: 'flaky' },
      { sessionId: r.id, kind: 'write', key: 'write' },
    ]);
    const order: string[] = [];
    const out = await drain(
      {
        read: async () => (order.push('read'), { note: 'Read it' }),
        look: async () => { throw new GiveUp('no such place'); },
        extract: async () => { throw new Error('try later'); },
        write: async () => (order.push('write'), { note: 'Wrote it' }),
      },
      { startFor: 2500 },
    );
    expect(out).toEqual({ done: 1, failed: 2, released: 0 });
    const by = Object.fromEntries((await steps(r.id)).map((s) => [s.key, s.status]));
    expect(by).toEqual({ ok: 'done', hopeless: 'failed', flaky: 'queued', write: 'queued' });
    await db.update(researchSteps).set({ runAfter: sql`now()` }).where(eq(researchSteps.sessionId, r.id));
    const spent = await drain({ extract: async () => {
      if (!(await currentStepSpend()!.reserveModelCall())) throw new Error('should have room');
      throw new AllowanceSpent('model calls');
    } }, { startFor: 1000 });
    expect(spent.released).toBe(1);
    const flaky = (await steps(r.id)).find((s) => s.key === 'flaky')!;
    expect(flaky.status).toBe('queued');
    expect(flaky.runAfter.getTime()).toBeGreaterThan(Date.now());
    expect(order).toEqual(['read']);
  }, 20_000);
});
