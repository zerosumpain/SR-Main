import { describe, expect, it, vi } from 'vitest';

vi.mock('$lib/db', () => ({ db: {} }));

import { loopVerdict, type LoopHealth } from './loop-health';

const health = (shippedRecently: number, shippedRecentlyCalled: number, error: string | null = null): LoopHealth => ({
  tools: { total: 40, enabled: 38, everCalled: 9, shippedRecently, shippedRecentlyCalled, windowDays: 14 }, error,
});

describe('whether what was built is used', () => {
  it('says so only when every one has been called', () => {
    expect(loopVerdict(health(3, 3)).state).toBe('closed');
    expect(loopVerdict(health(5, 2))).toEqual({ state: 'opening', line: '2 of the 5 tools built in 14 days have been called.' });
    expect(loopVerdict(health(1, 0))).toEqual({ state: 'open', line: '1 tool built in 14 days, and none has been called.' });
  });
  it('does not judge what it cannot', () => {
    expect(loopVerdict(health(0, 0)).state).toBe('unknown');
    expect(loopVerdict(health(3, 3, 'down')).state).toBe('unknown');
  });
});
