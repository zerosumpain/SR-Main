import { describe, it, expect, vi, beforeEach } from 'vitest';

// The lane SR-Spend reads the owner's bank through. What must hold: no token,
// no data; through Cloudflare, no data even WITH the token; and the sample
// household never stands in for the bank outside a dev build.

const env: Record<string, string | undefined> = {};
let isDev = false;
const loadSpend = vi.fn(async (o: { days: number }) => ({ from: 'f', to: 't', days: o.days, sources: [], txs: [], commitments: [], warnings: [], error: null, authDead: false, fetchedAt: 'now' }));

vi.mock('$env/dynamic/private', () => ({ env }));
vi.mock('$app/environment', () => ({
  get dev() {
    return isDev;
  },
}));
vi.mock('$lib/spend/load.server', () => ({ loadSpend }));

const { POST } = await import('./+server');
const TOKEN = 's'.repeat(48);

const call = (body: unknown, h: Record<string, string> = { authorization: `Bearer ${TOKEN}` }) =>
  (POST as any)({ request: new Request('http://127.0.0.1:4173/api/internal/spend', { method: 'POST', headers: { 'content-type': 'application/json', ...h }, body: JSON.stringify(body) }) });

beforeEach(() => {
  env.SPEND_READ_TOKEN = TOKEN;
  isDev = false;
  loadSpend.mockClear();
});

describe('POST /api/internal/spend', () => {
  it('reads the bank for a caller holding the token, on loopback', async () => {
    const res = await call({ days: 30, psuIp: '203.0.113.9' });
    expect(res.status).toBe(200);
    expect(res.headers.get('cache-control')).toBe('private, no-store');
    expect(loadSpend).toHaveBeenCalledWith({ days: 30, fresh: false, psuIp: '203.0.113.9' });
  });

  it('is a 404 without the token, with a wrong one, and when the token is unset or short', async () => {
    expect((await call({ days: 30 }, {})).status).toBe(404);
    expect((await call({ days: 30 }, { authorization: `Bearer ${'x'.repeat(48)}` })).status).toBe(404);
    env.SPEND_READ_TOKEN = undefined;
    expect((await call({ days: 30 })).status).toBe(404);
    env.SPEND_READ_TOKEN = 'short-token';
    expect((await call({ days: 30 }, { authorization: 'Bearer short-token' })).status).toBe(404);
    expect(loadSpend).not.toHaveBeenCalled();
  });

  it('is a 404 for anything that came through Cloudflare, token or not', async () => {
    expect((await call({ days: 30 }, { authorization: `Bearer ${TOKEN}`, 'cf-connecting-ip': '198.51.100.1' })).status).toBe(404);
    expect((await call({ days: 30 }, { authorization: `Bearer ${TOKEN}`, 'cf-ray': '8f00-LHR' })).status).toBe(404);
    expect(loadSpend).not.toHaveBeenCalled();
  });

  it('accepts only the windows the page offers, and drops an address that is not one', async () => {
    expect((await call({ days: 7 })).status).toBe(400);
    await call({ days: 90, psuIp: 'not an ip; drop table' });
    expect(loadSpend).toHaveBeenCalledWith(expect.objectContaining({ psuIp: null }));
  });

  it('never answers with the sample outside a dev build', async () => {
    const res = await call({ days: 30, sample: true });
    expect((await res.json()).sample).toBeUndefined();
    expect(loadSpend).toHaveBeenCalledOnce();
  });

  it('answers with the invented household in dev when asked', async () => {
    isDev = true;
    const out = await (await call({ days: 90, sample: true })).json();
    expect(out.sample).toBe(true);
    expect(out.txs.length).toBeGreaterThan(100);
    expect(loadSpend).not.toHaveBeenCalled();
  });
});
