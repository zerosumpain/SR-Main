import { describe, it, expect, vi } from 'vitest';

vi.mock('$app/environment', () => ({ dev: false }));
vi.mock('$lib/server/spend-auth', () => ({
  viaCloudflare: (r: Request) => r.headers.has('cf-connecting-ip'),
  hasSpendReadToken: (r: Request) => r.headers.get('authorization') === 'Bearer good',
}));
const readMail = vi.fn(async () => ({ items: [], readFrom: null, readAt: null, running: null, last: null }));
const startMailScan = vi.fn(() => ({ started: true, running: {} }));
vi.mock('$lib/spend/mail.server', () => ({ readMail, startMailScan, sampleMail: vi.fn() }));
const { POST } = await import('./+server');

const call = (body: unknown, headers: Record<string, string> = { authorization: 'Bearer good' }) =>
  POST({ request: new Request('http://127.0.0.1/api/internal/spend/mail', { method: 'POST', headers, body: JSON.stringify(body) }) } as never);

describe('/api/internal/spend/mail', () => {
  it('is closed without the token and through Cloudflare', async () => {
    expect((await call({ op: 'read' }, {})).status).toBe(404);
    expect((await call({ op: 'read' }, { authorization: 'Bearer good', 'cf-connecting-ip': '203.0.113.9' })).status).toBe(404);
    expect(readMail).not.toHaveBeenCalled();
  });

  it('reads, starts a scan, and refuses anything else', async () => {
    expect((await call({ op: 'read' })).status).toBe(200);
    expect(readMail).toHaveBeenCalled();
    expect((await call({ op: 'scan', days: 90 })).status).toBe(200);
    expect(startMailScan).toHaveBeenCalledWith(90);
    // The sample is for dev builds only.
    expect((await call({ op: 'scan', days: 90, sample: true })).status).toBe(200);
    expect(startMailScan).toHaveBeenCalledTimes(2);
    expect((await call({ op: 'scan', days: 9999 })).status).toBe(400);
  });
});
