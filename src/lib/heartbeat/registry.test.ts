import { describe, expect, it } from 'vitest';
import { getHandler, listHandlers } from './registry';

describe('heartbeat registry', () => {
  it('drives the schedulers that used to keep their own timers', () => {
    // The 04:00 model-routing croner and the monthly voice-drift croner.
    for (const name of ['model-routing', 'voice-drift']) {
      expect(getHandler(name)?.name).toBe(name);
    }
    // Retired 2026-12-25: they spoke into his threads unasked, and had no tools.
    for (const name of ['chat-continuation', 'conversation-checkin']) expect(getHandler(name)).toBeNull();
    // Gone with the site's own builder, 2026-12-26.
    for (const name of ['forge-schedules', 'build-progress-check', 'sandbox-proof']) expect(getHandler(name)).toBeNull();
    // `daydream-news` took over from the notebook brief, 2026-12-27.
    expect(getHandler('news-brief')).toBeNull();
    expect(getHandler('daydream-news')?.name).toBe('daydream-news');
    // The news page's own clock, 2026-12-28.
    expect(getHandler('news-pulse')?.defaultCadenceSeconds).toBe(1200);
    const names = listHandlers().map((h) => h.name);
    expect(new Set(names).size).toBe(names.length);
  });
});
