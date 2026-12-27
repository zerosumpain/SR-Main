import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('node:fs/promises', async (real) => ({ ...(await real<typeof import('node:fs/promises')>()), readFile: vi.fn(async () => { throw Object.assign(new Error('denied'), { code: 'EACCES' }); }) }));
import { clearCodexUsageCache, getCodexUsage } from './codex-usage';

const FIGURES = { plan_type: 'pro', rate_limit: { limit_reached: false, primary_window: { used_percent: 12, limit_window_seconds: 18_000, reset_at: 1_790_000_000 }, secondary_window: { used_percent: 31, limit_window_seconds: 604_800, reset_at: 1_790_500_000 } }, credits: { has_credits: false, balance: null } };
const answer = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });

describe('reading the ChatGPT allowance where the login cannot be read', () => {
  const said = vi.fn();
  beforeEach(() => {
    clearCodexUsageCache();
    said.mockReset();
    vi.spyOn(console, 'warn').mockImplementation(said);
    vi.spyOn(console, 'log').mockImplementation(() => {});
  });
  afterEach(() => vi.unstubAllGlobals());

  it('asks the bridge, on this host only', async () => {
    const f = vi.fn(async (_url: string) => answer(FIGURES));
    vi.stubGlobal('fetch', f);
    const u = await getCodexUsage();
    expect(u?.windows.map((w) => w.usedPercent)).toEqual([12, 31]);
    expect(u?.headline?.usedPercent).toBe(31);
    expect(f.mock.calls.map((c) => new URL(c[0]).hostname)).toEqual(['127.0.0.1']);
  });

  it('says so, once, when nothing can tell it', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => answer({ error: { message: 'not found' } }, 404)));
    await getCodexUsage();
    clearCodexUsageCache();
    await getCodexUsage();
    expect(said).toHaveBeenCalledTimes(1);
    expect(said.mock.calls[0][0]).toMatch(/bridge answered 404/);
  });
});
