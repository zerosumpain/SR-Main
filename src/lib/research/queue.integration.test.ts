/** The step queue against a real database: what happens when a worker dies, a run is paused, or the money runs out. */
import { afterEach, describe, expect, it } from 'vitest';
import { eq, sql } from 'drizzle-orm';
import { db } from '$lib/db';
import { researchSessions, researchSteps } from '$lib/db/schema';
import { AllowanceSpent, currentStepSpend } from '$lib/context/research-step';
import { claimStep, dropQueued, enqueue, failAbandoned, KEPT_FOR_WRITING, MAX_ATTEMPTS, failStep, finishStep, renewStep, reserve } from './queue.server';
import { drain, GiveUp } from './drain.server';
import { takeTurns } from './test-lock';

takeTurns();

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

  it('puts a skipped step back only when asked to, in the round it is asked for', async () => {
    const r = await run();
    await enqueue([{ sessionId: r.id, kind: 'read', key: 'read:a', round: 1 }, { sessionId: r.id, kind: 'read', key: 'read:b', round: 1 }]);
    await db.update(researchSteps).set({ status: 'skipped', finishedAt: new Date(), result: { dropped: true } }).where(sql`session_id = ${r.id} AND key = 'read:a'`);
    await db.update(researchSteps).set({ status: 'done' }).where(sql`session_id = ${r.id} AND key = 'read:b'`);
    const again = ['read:a', 'read:b'].map((key) => ({ sessionId: r.id, kind: 'read' as const, key, round: 2 }));
    expect(await enqueue(again)).toBe(0);
    expect(await enqueue(again, db, { revive: true })).toBe(1);
    const rows = await steps(r.id);
    expect(rows.find((s) => s.key === 'read:a')).toMatchObject({ status: 'queued', round: 2, ord: 210, attempts: 0, result: null, finishedAt: null });
    expect(rows.find((s) => s.key === 'read:b')).toMatchObject({ status: 'done', round: 1 });
  });

  it('stops handing out a step whose worker dies every time', async () => {
    const r = await run();
    await enqueue([{ sessionId: r.id, kind: 'look', key: 'a' }]);
    const die = () => db.update(researchSteps).set({ leaseUntil: new Date(Date.now() - 1000) }).where(eq(researchSteps.sessionId, r.id));
    for (let i = 0; i < MAX_ATTEMPTS; i += 1) {
      expect(await claimStep('w')).not.toBeNull();
      expect((await failAbandoned()).filter((s) => s.sessionId === r.id)).toEqual([]);
      await die();
    }
    expect(await claimStep('w')).toBeNull();
    expect((await failAbandoned()).filter((s) => s.sessionId === r.id)).toHaveLength(1);
    expect((await steps(r.id))[0]).toMatchObject({ status: 'failed', attempts: MAX_ATTEMPTS, leaseBy: null });
  });

  it('shares its lanes between runs, however early one of them began', async () => {
    const [a, b] = [await run(), await run()];
    await enqueue([1, 2, 3, 4, 5].map((n) => ({ sessionId: a.id, kind: 'look' as const, key: `a${n}` })));
    await enqueue([1, 2, 3].map((n) => ({ sessionId: b.id, kind: 'look' as const, key: `b${n}` })));
    const got = [await claimStep('1'), await claimStep('2'), await claimStep('3'), await claimStep('4')];
    expect(got.map((s) => s?.sessionId)).toEqual([a.id, b.id, a.id, b.id]);
    // Neither may take a third.
    expect(await claimStep('5')).toBeNull();
    // One lane: they take turns rather than one of them waiting for the other to end.
    for (const s of got) await finishStep(s!, s!.leaseBy!, { status: 'done' });
    expect((await claimStep('6'))?.sessionId).toBe(a.id);
  });

  it('keeps the last model calls of the day for the answer', async () => {
    const r = await run({ limits: { modelCallsPerRun: 100, modelCallsPerDay: KEPT_FOR_WRITING + 2 } });
    await enqueue([{ sessionId: r.id, kind: 'extract', key: 'e' }]);
    const extract = (await claimStep('w'))!;
    expect([await reserve(extract, 'model'), await reserve(extract, 'model'), await reserve(extract, 'model')]).toEqual([true, true, false]);
    await finishStep(extract, 'w', { status: 'done' });
    await enqueue([{ sessionId: r.id, kind: 'write', key: 'w' }]);
    expect(await reserve((await claimStep('w'))!, 'model')).toBe(true);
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
