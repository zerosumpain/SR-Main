/**
 * Two overlapping summariser requests must share ONE batch.
 *
 * The /releases button used to send 25 releases in one request. Cloudflare
 * ended it with a 524 at 100s while the server carried on, so the next click
 * selected the same oldest pending rows and paid for them a second time. A
 * caller arriving while a batch runs now gets that batch's result.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';

const selects = vi.fn();
let release: () => void = () => {};

// The batch's row pick resolves to no rows, and only once `release` is called,
// so a second caller arrives mid-batch. The count resolves at once.
function chain(gate: Promise<void> | null) {
  const result = gate ? gate.then(() => []) : Promise.resolve([{ n: 0 }]);
  const c: Record<string, unknown> = {};
  for (const m of ['from', 'where', 'orderBy', 'limit']) c[m] = () => c;
  c.then = (ok: (v: unknown) => unknown, bad: (e: unknown) => unknown) => result.then(ok, bad);
  return c;
}

vi.mock('$lib/db', () => ({
  db: {
    select: (fields: Record<string, unknown>) => {
      selects(fields);
      const rowPick = 'stranded' in fields;
      return chain(rowPick ? new Promise<void>((r) => (release = r)) : null);
    },
  },
}));

describe('summarisePending', () => {
  beforeEach(() => {
    selects.mockClear();
  });

  it('gives a caller that arrives mid-batch the batch already running', async () => {
    const { summarisePending } = await import('$lib/releases/summarise');
    const a = summarisePending(6);
    const b = summarisePending(6);
    expect(b).toBe(a);
    release();
    const [ra, rb] = await Promise.all([a, b]);
    expect(rb).toEqual(ra);
    // One row pick and one count: a second batch would have picked again.
    expect(selects).toHaveBeenCalledTimes(2);
  });

  it('starts a fresh batch once the previous one has finished', async () => {
    const { summarisePending } = await import('$lib/releases/summarise');
    const first = summarisePending(6);
    release();
    await first;
    const second = summarisePending(6);
    expect(second).not.toBe(first);
    release();
    await second;
    expect(selects).toHaveBeenCalledTimes(4);
  });
});
