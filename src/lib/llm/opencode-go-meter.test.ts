import { describe, expect, it } from 'vitest';
import { opencodeGoMeters, readingAge, subscriptionMeter, type OpencodeGoUsageView } from './opencode-go-meter';

const NOW = Date.parse('2026-12-23T12:00:00Z');
const FLASH = 'opencode-go/deepseek-v4.1-flash';
const usage = (monthlyFull = false): OpencodeGoUsageView => ({
  fetchedAt: NOW,
  windows: [
    { id: 'rolling', usedPercent: 72, resetAt: NOW + 2 * 3_600_000, limitReached: false },
    { id: 'weekly', usedPercent: 45, resetAt: NOW + 86_400_000, limitReached: false },
    { id: 'monthly', usedPercent: 50, resetAt: null, limitReached: monthlyFull },
  ],
});

describe('opencodeGoMeters', () => {
  it('puts the window nearest its limit first, and a spent one before that', () => {
    expect(opencodeGoMeters(usage(), FLASH, NOW).map((m) => m.windowLabel)).toEqual(['5H', 'MONTHLY', 'WEEKLY']);
    expect(opencodeGoMeters(usage(true), FLASH, NOW)[0]).toMatchObject({ windowLabel: 'MONTHLY', limitReached: true });
  });

  it('says nothing for another model, or with no reading', () => {
    expect(opencodeGoMeters(usage(), 'deepseek/deepseek-v4-pro', NOW)).toEqual([]);
    expect(opencodeGoMeters(null, FLASH, NOW)).toEqual([]);
  });

  it('dates a reading that was carried forward', () => {
    expect(readingAge(NOW - 60_000, NOW)).toBeNull();
    expect(opencodeGoMeters(usage(), FLASH, NOW + 10 * 60_000)[0].title).toContain('as of 10 min ago');
  });
});

describe('subscriptionMeter', () => {
  it('shows the subscription that is answering, and no other', () => {
    expect(subscriptionMeter({ codex: null, opencodeGo: usage() }, FLASH, NOW)?.usedPercent).toBe(72);
    expect(subscriptionMeter({ codex: null, opencodeGo: usage() }, 'codex/gpt-6-sol', NOW)).toBeNull();
  });
});
