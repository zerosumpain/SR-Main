import { describe, it, expect, vi } from 'vitest';

vi.mock('$app/environment', () => ({ dev: false }));
vi.mock('$lib/server/spend-auth', () => ({
  viaCloudflare: (r: Request) => r.headers.has('cf-connecting-ip'),
  hasSpendReadToken: (r: Request) => r.headers.get('authorization') === 'Bearer good',
}));
const loadPayPal = vi.fn(async (w: { from: string; to: string }) => ({ ...w, rows: [], warnings: [], error: null }));
vi.mock('$lib/spend/paypal.server', () => ({ loadPayPal }));
const { POST } = await import('./+server');

const call = (body: unknown, headers: Record<string, string> = { authorization: 'Bearer good' }) =>
  POST({ request: new Request('http://127.0.0.1/api/internal/spend/paypal', { method: 'POST', headers, body: JSON.stringify(body) }) } as never);
const window = { from: '2026-10-01', to: '2026-12-20' };

describe('/api/internal/spend/paypal', () => {
  it('is closed without the token and through Cloudflare', async () => {
    expect((await call(window, {})).status).toBe(404);
    expect((await call(window, { authorization: 'Bearer good', 'cf-connecting-ip': '203.0.113.9' })).status).toBe(404);
    expect(loadPayPal).not.toHaveBeenCalled();
  });
  it('reads a window, refuses a bad one, and never answers with the sample outside dev', async () => {
    expect((await call({ ...window, sample: true })).status).toBe(200);
    expect(loadPayPal).toHaveBeenCalledWith(window);
    for (const bad of [{}, { from: '2026-12-20', to: '2026-10-01' }, { from: '2020-01-01', to: '2026-10-01' }, { from: 'x', to: 'y' }]) expect((await call(bad)).status).toBe(400);
  });
});
