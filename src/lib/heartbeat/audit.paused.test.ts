import { beforeEach, describe, expect, it, vi } from 'vitest';

const h = vi.hoisted(() => ({ told: [] as Record<string, unknown>[], sets: [] as Record<string, unknown>[], fail: false }));
vi.mock('$lib/db', () => {
  const tx = {
    insert: () => ({ values: async () => {} }),
    update: () => ({ set: (v: Record<string, unknown>) => (h.sets.push(v), { where: async () => {} }) }),
  };
  return { db: { select: () => ({ from: () => ({ where: () => ({ limit: async () => [] }) }) }), transaction: async (fn: (t: typeof tx) => Promise<void>) => fn(tx) } };
});
vi.mock('$lib/server/notify', () => ({
  notifyOwner: async (n: Record<string, unknown>) => {
    if (h.fail) throw new Error('down');
    h.told.push(n);
  },
}));
import { recordPulse } from './audit';

const pulse = (consecutiveFailures: number, outcome: 'error' | 'ok' = 'error') =>
  recordPulse({ actionId: 'a1', actionName: 'synthetic-import', result: { outcome, summary: 'token refused' }, durationMs: 1, nextRunAt: new Date(), action: { consecutiveFailures, cadenceSeconds: 60 } });

describe('an action that parks itself', () => {
  beforeEach(() => {
    h.told = [];
    h.sets = [];
    h.fail = false;
  });

  it('tells the owner once, on the failure that pauses it', async () => {
    await pulse(8);
    expect(h.told).toEqual([]);
    await pulse(9);
    expect(h.told).toHaveLength(1);
    expect(h.told[0]).toMatchObject({ category: 'connections', title: 'Background job paused: synthetic-import', dedupeKey: 'heartbeat-paused:a1' });
    expect(h.sets.at(-1)).toMatchObject({ status: 'paused' });
  });

  it('says nothing about a success, and survives a failed alert', async () => {
    await pulse(9, 'ok');
    expect(h.told).toEqual([]);
    h.fail = true;
    await expect(pulse(9)).resolves.toBeUndefined();
  });
});
