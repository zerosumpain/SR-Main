import { beforeEach, describe, expect, it, vi } from 'vitest';

/** Hold, read by the clock that runs what was put off: his own reminders come, jkai's acts and turns wait. */

const h = vi.hoisted(() => ({ held: true, due: [] as unknown[], fired: [] as string[], passed: [] as string[] }));
vi.mock('$lib/db', () => ({ db: { select: () => ({ from: () => ({ where: () => ({ limit: async () => h.due }) }) }) } }));
vi.mock('$lib/brain/hold.server', () => ({ isHeld: async () => h.held }));
vi.mock('./executor', () => ({
  DEFER_GRACE_MS: 30 * 60_000,
  fireCallback: async (r: { id: string }) => (h.fired.push(r.id), { ok: true, summary: '' }),
  passOver: async (r: { id: string }) => (h.passed.push(r.id), { ok: false, summary: '' }),
}));

const { runTick } = await import('./engine');
const now = new Date('2033-03-04T23:00:00Z');
const row = (id: string, kind: string, minutes: number) => ({ id, name: id, kind, fireAt: new Date(now.getTime() - minutes * 60_000) });

describe('what was put off, on hold', () => {
  beforeEach(() => {
    Object.assign(h, { held: true, fired: [], passed: [], due: [row('reminder', 'reply', 90), row('lights', 'tool', 5), row('turn', 'orchestrator-turn', 5), row('old', 'tool', 31)] });
  });

  it('lets a reminder come, keeps the rest waiting, and gives up on one held past its use', async () => {
    await runTick(now);
    expect(h.fired).toEqual(['reminder']);
    expect(h.passed).toEqual(['old']);
  });

  it('runs them all when nothing is held', async () => {
    h.held = false;
    await runTick(now);
    expect(h.fired).toEqual(['reminder', 'lights', 'turn', 'old']);
    expect(h.passed).toEqual([]);
  });
});
