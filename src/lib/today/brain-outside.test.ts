import { describe, expect, it, vi } from 'vitest';

vi.mock('./waiting.server', () => ({ loadWaiting: vi.fn() }));
vi.mock('$lib/server/models/codex-usage', () => ({ getCodexUsage: vi.fn() }));

const { quick } = await import('./brain-outside.server');

describe('a slow answer', () => {
  it('is not waited for, and is used once it has come', async () => {
    let give: (n: number) => void = () => {};
    const read = quick(() => new Promise<number>((r) => (give = r)), 5, 60_000);
    expect(await read()).toBeNull();
    give(3);
    await new Promise((r) => setTimeout(r, 1));
    expect(await read()).toBe(3);
  });

  it('falls back to what was known when the next read fails', async () => {
    let calls = 0;
    const read = quick(async () => {
      if (++calls > 1) throw new Error('down');
      return 0;
    }, 50, -1);
    expect(await read()).toBe(0);
    expect(await read()).toBe(0);
  });
});
