import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const auth = vi.hoisted(() => ({ get: vi.fn() }));
vi.mock('./codex-auth', () => ({ getCodexAuth: auth.get }));
import { __forgetUsage, figuresOf, readUsage } from './usage';

const WINDOW = { used_percent: 31, limit_window_seconds: 604_800, reset_at: 1_790_500_000 };
const BODY = { plan_type: 'pro', email: 'someone@example.test', account_id: 'acc-1', rate_limit: { limit_reached: false, primary_window: { ...WINDOW, extra: 'x' }, secondary_window: null }, credits: { has_credits: true, balance: '4.5', owner: 'someone' } };

describe('the allowance, for a caller that cannot read the login', () => {
  beforeEach(() => {
    __forgetUsage();
    auth.get.mockReset().mockImplementation(async (o?: { rejectedToken?: string }) => ({ accessToken: o?.rejectedToken ? 'new-token' : 'old-token', accountId: 'acc-1' }));
  });
  afterEach(() => vi.unstubAllGlobals());

  it('passes on the figures and nothing about whose they are', () => {
    const out = figuresOf(BODY);
    expect(out.rate_limit.primary_window).toEqual(WINDOW);
    expect(JSON.stringify(out)).not.toMatch(/someone|acc-1|extra/);
    expect(figuresOf(null).rate_limit).toEqual({ limit_reached: false, primary_window: null, secondary_window: null });
  });

  it('asks once for everybody who wants to know', async () => {
    const f = vi.fn(async () => new Response(JSON.stringify(BODY)));
    vi.stubGlobal('fetch', f);
    const [a, b] = await Promise.all([readUsage(), readUsage()]);
    await readUsage();
    expect(a.figures?.plan_type).toBe('pro');
    expect(b).toBe(a);
    expect(f).toHaveBeenCalledTimes(1);
  });

  it('gets a new token when the old one is refused', async () => {
    const f = vi.fn(async (_u: string, init: RequestInit) => (JSON.stringify(init.headers).includes('new-token') ? new Response(JSON.stringify(BODY)) : new Response('', { status: 401 })));
    vi.stubGlobal('fetch', f);
    expect((await readUsage()).figures).toBeTruthy();
    expect(auth.get).toHaveBeenLastCalledWith({ rejectedToken: 'old-token' });
  });

  it('says why it has none, without the token in it', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response('', { status: 500 })));
    expect(await readUsage()).toEqual({ error: 'ChatGPT answered 500' });
  });
});
