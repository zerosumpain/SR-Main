import { describe, it, expect } from 'vitest';
import {
  VITALS_DEFAULTS,
  roundPulse,
  isStale,
  type VitalsState,
  type WeatherCondition,
} from '$lib/vitals/state';

describe('roundPulse', () => {
  it('rounds to whole beats, matching the watch', () => {
    expect(roundPulse(72)).toBe(72);
    expect(roundPulse(72.6)).toBe(73);
    expect(roundPulse(60)).toBe(60);
  });
});

describe('isStale', () => {
  it('returns true if dataAge > 21600', () => {
    expect(isStale(21601)).toBe(true);
    expect(isStale(21600)).toBe(false);
    expect(isStale(0)).toBe(false);
  });
});


describe('VITALS_DEFAULTS', () => {
  it('has valid default state', () => {
    expect(VITALS_DEFAULTS.pulse).toBe(60);
    expect(VITALS_DEFAULTS.stale).toBe(true);
    expect(VITALS_DEFAULTS.sources.heartRate).toBe(false);
  });

  it('has no room for readings no page prints: the feed is public', () => {
    for (const k of ['recovery', 'strain', 'sleepQuality', 'dataAge']) expect(VITALS_DEFAULTS).not.toHaveProperty(k);
  });
});
