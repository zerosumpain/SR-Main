import { describe, expect, it, vi } from 'vitest';

/** Hold in the engine: a held job does not run and pays nothing for it; one that keeps people safe runs. */

const h = vi.hoisted(() => ({ ran: [] as string[], pulses: [] as Array<{ actionName: string; result: { outcome: string; summary: string }; action?: unknown }> }));
const row = (name: string) => ({ id: name, name, kind: 'system-scan', status: 'active', cadenceSeconds: 86_400, nextRunAt: null, config: {}, consecutiveFailures: 2, activeHoursStart: null, activeHoursEnd: null, activeHoursTz: null });

vi.mock('node:os', () => ({ default: { hostname: () => 'a-test-box' } }));
vi.mock('$lib/db', () => ({ db: { select: () => ({ from: () => ({ where: async () => [row('daydream-think'), row('household-live')] }) }) } }));
vi.mock('$lib/daydream/dreaming.server', () => ({ dreaming: () => () => {} }));
vi.mock('./registry', () => ({ getHandler: (name: string) => ({ name, run: async () => (h.ran.push(name), { outcome: 'ok', summary: 'quiet' }) }) }));
vi.mock('./handlers/targeted', () => ({ runTargetedAction: vi.fn() }));
vi.mock('./seed', () => ({ seedDefaultActions: async () => {} }));
vi.mock('./audit', () => ({ prunePulses: vi.fn(), recordPulse: async (p: (typeof h.pulses)[number]) => void h.pulses.push(p) }));
vi.mock('$lib/events/store', () => ({ prunePlatformEvents: vi.fn() }));
vi.mock('$lib/brain/hold.server', () => ({ isHeld: async () => true }));
vi.mock('$lib/brain/runs.server', () => ({ jobRun: () => ({ started: async () => {}, ended: async () => {} }), pruneRuns: vi.fn() }));

const { startHeartbeatEngine, stopHeartbeatEngine } = await import('./engine');

describe('a held job', () => {
  it('is skipped quietly and looks again soon, while household-live still runs', async () => {
    await startHeartbeatEngine();
    await vi.waitFor(() => expect(h.pulses).toHaveLength(2));
    stopHeartbeatEngine();

    expect(h.ran).toEqual(['household-live']);
    const held = h.pulses.find((p) => p.actionName === 'daydream-think') as (typeof h.pulses)[number] & { nextRunAt: Date };
    expect(held.result).toEqual({ outcome: 'skipped', summary: 'on hold' });
    // No `action`: nothing is added to or taken off its failure budget.
    expect(held.action).toBeUndefined();
    expect(held.nextRunAt.getTime() - Date.now()).toBeLessThanOrEqual(10 * 60_000);
  });
});
