import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const kept = vi.hoisted(() => ({ value: null as unknown }));
vi.mock('$lib/server/models/settings', () => ({
  getSetting: async () => kept.value,
  setSetting: async (_: string, v: unknown) => void (kept.value = v),
  deleteSetting: async () => void (kept.value = null),
}));
import { dreaming, dreamingNow } from './dreaming.server';

describe('whether he is dreaming', () => {
  beforeEach(() => void vi.useFakeTimers({ now: new Date('2026-12-28T10:00:00Z') }));
  afterEach(() => void vi.useRealTimers());

  it('says nothing of a run that decides at once there is nothing to do', async () => {
    const end = dreaming('daydream-mull');
    await vi.advanceTimersByTimeAsync(1000);
    end();
    await vi.advanceTimersByTimeAsync(10_000);
    expect(kept.value).toBeNull();
  });

  it('says so while one goes on, and stops when it ends', async () => {
    const end = dreaming('daydream-think');
    await vi.advanceTimersByTimeAsync(5000);
    expect(await dreamingNow()).toEqual({ name: 'daydream-think', since: '2026-12-28T10:00:00.000Z' });
    await vi.advanceTimersByTimeAsync(10 * 60_000);
    expect(await dreamingNow()).not.toBeNull();
    end();
    await vi.advanceTimersByTimeAsync(0);
    expect(await dreamingNow()).toBeNull();
  });

  it('does not believe one whose process died', async () => {
    kept.value = { at: Date.now() - 4 * 60_000, runs: [{ name: 'daydream-think', since: 'x' }] };
    expect(await dreamingNow()).toBeNull();
  });
});
