import { describe, expect, it } from 'vitest';
import { binSteps, STEP_BINS } from './steps';

describe('steps by the quarter-hour', () => {
  const bounds = { start: 1_000_000, end: 1_000_000 + 86_400 };
  it('bins samples by quarter-hour from local midnight', () => {
    const r = binSteps(
      [
        { date: bounds.start + 60, steps: 100 }, // 00:01
        { date: bounds.start + 12 * 3600 + 5 * 60, steps: 250 }, // 12:05
        { date: bounds.start + 12 * 3600 + 14 * 60, steps: 50 }, // 12:14, same bin
        { date: bounds.end + 10, steps: 999 }, // tomorrow: dropped
      ],
      bounds,
      bounds.start + 13 * 3600,
    );
    expect(r.bins).toHaveLength(STEP_BINS);
    expect(r.bins[0]).toBe(100);
    expect(r.bins[48]).toBe(300);
    expect(r.total).toBe(400);
    expect(r.nowBin).toBe(52);
  });
  it('tells no samples apart from a recorded zero', () => {
    expect(binSteps([], bounds, bounds.start).total).toBeNull();
    expect(binSteps([{ date: bounds.start, steps: 0 }], bounds, bounds.start).total).toBe(0);
  });
});
