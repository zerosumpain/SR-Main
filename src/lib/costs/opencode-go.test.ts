import { describe, expect, it, vi } from 'vitest';

vi.mock('$lib/db', () => ({ db: {} }));

const { rollUpOpencodeGo } = await import('./opencode-go.server');

const row = (over: Record<string, unknown> = {}) => ({
  activity: 'daydream',
  source: null,
  model: 'deepseek-v4.1-flash',
  peak: false,
  calls: 2,
  tokensIn: 1_000_000,
  tokensOut: 100_000,
  cacheRead: 0,
  costUsd: 0,
  ...over,
});

describe('rollUpOpencodeGo', () => {
  it('adds up each activity, doubling the list value of peak calls', () => {
    const { total, byActivity } = rollUpOpencodeGo([
      row(),
      row({ peak: true }),
      row({ activity: 'mail-triage', tokensIn: 0, tokensOut: 0, calls: 1, costUsd: 0.5 }),
    ]);
    expect(byActivity).toHaveLength(2);
    expect(byActivity[0]).toMatchObject({ calls: 4, tokensIn: 2_000_000 });
    // 1M in at $0.15 and 100k out at $0.60 per million is $0.21, then twice that.
    expect(byActivity[0].listValueUsd).toBeCloseTo(0.63, 10);
    expect(total.calls).toBe(5);
    expect(total.costUsd).toBe(0.5);
  });

  it('counts a call on a model it has no price for, at no value', () => {
    expect(rollUpOpencodeGo([row({ model: 'something-new' })]).total).toMatchObject({ calls: 2, listValueUsd: 0 });
    expect(rollUpOpencodeGo([]).byActivity).toEqual([]);
  });
});
