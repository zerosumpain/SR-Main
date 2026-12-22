import { describe, it, expect, vi, beforeEach } from 'vitest';

// Payee look-ups spend model time and keep what they find, so the same door as
// the bank read: the token, loopback only.

const env: Record<string, string | undefined> = {};
let isDev = false;
const lookUpPayees = vi.fn(async (ps: Array<{ key: string }>, _o?: unknown) => ps.map((p) => ({ key: p.key })));
const readLookups = vi.fn(async () => ({ a: { key: 'a' } }));
const classifyPayees = vi.fn(async (ps: Array<{ key: string }>) => ps.map((p) => ({ key: p.key, category: 'Pets', confidence: 'high' })));
const setOwnerCategory = vi.fn(async (p: { key: string }) => ({ key: p.key }));

vi.mock('$env/dynamic/private', () => ({ env }));
vi.mock('$app/environment', () => ({
  get dev() {
    return isDev;
  },
}));
vi.mock('$lib/spend/lookup.server', async () => ({ lookUpPayees, readLookups, setOwnerCategory, classifyPayees, sampleClassify: vi.fn(), sampleLookups: (ps: Array<{ key: string }>) => ps }));

const { POST } = await import('./+server');
const TOKEN = 'l'.repeat(48);
const call = (body: unknown, h: Record<string, string> = { authorization: `Bearer ${TOKEN}` }) =>
  (POST as any)({ request: new Request('http://127.0.0.1:4173/api/internal/spend/lookup', { method: 'POST', headers: { 'content-type': 'application/json', ...h }, body: JSON.stringify(body) }) });

beforeEach(() => {
  env.SPEND_READ_TOKEN = TOKEN;
  isDev = false;
  vi.clearAllMocks();
});

describe('POST /api/internal/spend/lookup', () => {
  it('reads, searches and sets for a caller holding the token, on loopback', async () => {
    expect(await (await call({ op: 'read' })).json()).toEqual({ lookups: { a: { key: 'a' } } });
    expect((await call({ op: 'search', payees: [{ key: 'a', name: 'A' }] })).status).toBe(200);
    expect(lookUpPayees).toHaveBeenCalledWith([{ key: 'a', name: 'A' }], { refresh: false });
    expect(await (await call({ op: 'classify', payees: [{ key: 'a', name: 'A' }] })).json()).toEqual({ sorted: [{ key: 'a', category: 'Pets', confidence: 'high' }] });
    expect((await call({ op: 'set', key: 'a', name: 'A', category: 'Pets' })).status).toBe(200);
    expect(setOwnerCategory).toHaveBeenCalledWith({ op: 'set', key: 'a', name: 'A', category: 'Pets' });
  });

  it('is a 404 without the token or through Cloudflare, and does nothing', async () => {
    expect((await call({ op: 'read' }, {})).status).toBe(404);
    expect((await call({ op: 'search', payees: [{ key: 'a', name: 'A' }] }, { authorization: `Bearer ${TOKEN}`, 'cf-ray': 'x' })).status).toBe(404);
    expect(readLookups).not.toHaveBeenCalled();
    expect(lookUpPayees).not.toHaveBeenCalled();
  });

  it('refuses a malformed request before any search', async () => {
    expect((await call({ op: 'search', payees: [] })).status).toBe(400);
    expect(lookUpPayees).not.toHaveBeenCalled();
  });

  it('uses invented answers only in dev, when asked', async () => {
    await call({ op: 'search', payees: [{ key: 'a', name: 'A' }], sample: true });
    expect(lookUpPayees.mock.calls[0][1]).toEqual({ refresh: false });
    isDev = true;
    await call({ op: 'search', payees: [{ key: 'a', name: 'A' }], sample: true });
    expect(lookUpPayees.mock.calls[1][1]).toHaveProperty('search');
  });
});
