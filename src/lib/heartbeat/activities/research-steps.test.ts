import os from 'node:os';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const m = vi.hoisted(() => ({ tend: vi.fn(), drain: vi.fn(), watches: vi.fn(), tell: vi.fn() }));
vi.mock('$lib/research/steps/tend.server', () => ({ tend: m.tend }));
vi.mock('$lib/research/drain.server', () => ({ drain: m.drain }));
vi.mock('$lib/research/steps/index.server', () => ({ HANDLERS: {} }));
vi.mock('$lib/research/watch.server', () => ({ queueDueWatches: m.watches }));
vi.mock('$lib/research/steps/tell.server', () => ({ tellOwner: m.tell }));

const { researchSteps } = await import('./research-steps');
const run = () => researchSteps.run({ now: new Date() } as unknown as Parameters<typeof researchSteps.run>[0]);

beforeEach(() => {
  vi.restoreAllMocks();
  vi.spyOn(os, 'hostname').mockReturnValue('somewhere');
  m.tend.mockResolvedValue({ paused: 0, closing: 0, woken: 0, rescued: 0 });
  m.drain.mockResolvedValue({ done: 0, failed: 0, released: 0 });
  m.watches.mockResolvedValue(0);
  m.tell.mockResolvedValue({ finished: 0, changed: 0, digest: false });
});

describe('research-steps', () => {
  it('does nothing on the test machine', async () => {
    vi.spyOn(os, 'hostname').mockReturnValue('homeserv');
    m.drain.mockClear();
    expect((await run()).outcome).toBe('skipped');
    expect(m.drain).not.toHaveBeenCalled();
  });

  it('is well even when steps failed or a message could not be sent', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    m.drain.mockResolvedValue({ done: 3, failed: 2, released: 1 });
    m.tell.mockRejectedValue(new Error('no'));
    const out = await run();
    expect(out.outcome).toBe('ok');
    expect(out.summary).toBe("3 steps done · 2 failed · 1 waiting for tomorrow's allowance · owner not told");
    expect((await run()).outcome).toBe('ok');
  });

  it('says so when the database is down', async () => {
    m.tend.mockRejectedValue(new Error('connection refused'));
    await expect(run()).rejects.toThrow('connection refused');
  });
});
