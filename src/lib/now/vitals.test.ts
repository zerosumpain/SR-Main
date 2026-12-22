import { describe, expect, it } from 'vitest';
import { VITALS_DEFAULTS } from '$lib/vitals/state';
import { nowVitals, readAt } from './vitals';

describe('what /now is sent of the vitals', () => {
  const at = '2026-12-21T22:31:00.000Z';
  it('is only what the page prints', () => {
    const sent = nowVitals({ ...VITALS_DEFAULTS, pulse: 64, pulseAt: at })!;
    expect(Object.keys(sent).sort()).toEqual(['dayPhase', 'pulse', 'pulseAt', 'sources', 'sun', 'town', 'weather']);
    expect(Object.keys(sent.sources)).toEqual(['weather']);
    expect(sent.pulse).toBe(64);
    expect(nowVitals(null)).toBeNull();
  });
  it('sends no heart rate when the feed gives no time for it', () => {
    expect(nowVitals({ ...VITALS_DEFAULTS, pulse: 71, pulseAt: undefined })!.pulse).toBe(0);
  });
  it('says last night only once London has gone past midnight', () => {
    expect(readAt(at, '2026-12-21T23:50:00.000Z')).toBe('22:31');
    expect(readAt(at, '2026-12-22T00:10:00.000Z')).toBe('22:31 last night');
    // In July, London is an hour ahead: half past eleven UTC is already tomorrow.
    expect(readAt('2026-07-01T22:30:00.000Z', '2026-07-01T23:30:00.000Z')).toBe('23:30 last night');
    expect(readAt('2026-07-01T23:10:00.000Z', '2026-07-01T23:30:00.000Z')).toBe('00:10');
  });
});
