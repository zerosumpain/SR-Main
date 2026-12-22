import { describe, expect, it } from 'vitest';
import { readPulse } from './pulse';

const NOW = Date.parse('2026-10-09T13:40:00Z');
const minsAgo = (m: number) => new Date(NOW - m * 60_000).toISOString();

describe('reading the pulse', () => {
  it('needs the heart-rate reading’s own time, fresh within six hours', () => {
    expect(readPulse({ pulse: 52.4, pulseAt: minsAgo(11) }, NOW)).toEqual({ state: 'fresh', bpm: 52, at: minsAgo(11) });
    expect(readPulse({ pulse: 52, pulseAt: minsAgo(7 * 60) }, NOW)).toEqual({ state: 'stale', at: minsAgo(7 * 60) });
    // The feed's placeholder 60 with no reading behind it is not a pulse.
    expect(readPulse({ pulse: 60 }, NOW)).toEqual({ state: 'none' });
    expect(readPulse({ pulse: 0, pulseAt: minsAgo(3) }, NOW)).toEqual({ state: 'none' });
    expect(readPulse({ pulse: 60, pulseAt: 'garbage' }, NOW)).toEqual({ state: 'none' });
    expect(readPulse(null, NOW)).toEqual({ state: 'none' });
  });
});
