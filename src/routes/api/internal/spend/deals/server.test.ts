import { describe, it, expect, vi, beforeEach } from 'vitest';

// The deals lane spends model time, so the same door as the bank read: the
// token, loopback only, and never a search for anyone else.

const env: Record<string, string | undefined> = {};
let isDev = false;
const researchDeals = vi.fn(async (cs: Array<{ key: string }>) => cs.map((c) => ({ key: c.key })));

vi.mock('$env/dynamic/private', () => ({ env }));
vi.mock('$app/environment', () => ({
  get dev() {
    return isDev;
  },
}));
vi.mock('$lib/spend/deals.server', async () => ({ researchDeals, sampleDeals: (cs: Array<{ key: string }>) => cs.map((c) => ({ key: c.key, sample: true })) }));

const { POST } = await import('./+server');
const TOKEN = 'd'.repeat(48);
const ok = { key: 'k', kind: 'mobile', name: 'Skyline Mobile', monthlyMinor: 2400 };
const call = (body: unknown, h: Record<string, string> = { authorization: `Bearer ${TOKEN}` }) =>
  (POST as any)({ request: new Request('http://127.0.0.1:4173/api/internal/spend/deals', { method: 'POST', headers: { 'content-type': 'application/json', ...h }, body: JSON.stringify(body) }) });

beforeEach(() => {
  env.SPEND_READ_TOKEN = TOKEN;
  isDev = false;
  researchDeals.mockClear();
});

describe('POST /api/internal/spend/deals', () => {
  it('searches for a caller holding the token, on loopback', async () => {
    const res = await call({ candidates: [ok] });
    expect(res.status).toBe(200);
    expect(researchDeals).toHaveBeenCalledWith([ok]);
  });

  it('is a 404 without the token or through Cloudflare, and searches nothing', async () => {
    expect((await call({ candidates: [ok] }, {})).status).toBe(404);
    expect((await call({ candidates: [ok] }, { authorization: `Bearer ${TOKEN}`, 'cf-connecting-ip': '198.51.100.1' })).status).toBe(404);
    expect(researchDeals).not.toHaveBeenCalled();
  });

  it('refuses a malformed list before any search', async () => {
    expect((await call({ candidates: [{ ...ok, kind: 'mortgage' }] })).status).toBe(400);
    expect(researchDeals).not.toHaveBeenCalled();
  });

  it('answers with invented deals only in dev, when asked', async () => {
    await call({ candidates: [ok], sample: true });
    expect(researchDeals).toHaveBeenCalledOnce();
    isDev = true;
    const out = await (await call({ candidates: [ok], sample: true })).json();
    expect(out.sample).toBe(true);
    expect(researchDeals).toHaveBeenCalledOnce();
  });
});
