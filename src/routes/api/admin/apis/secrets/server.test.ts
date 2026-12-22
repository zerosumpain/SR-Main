// The website's door to the credential register. What matters here is who may
// use it, that the chat's form can say nothing about where a key goes, and that
// what was typed never comes back out.

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const h = vi.hoisted(() => ({
  save: vi.fn(),
  refuse: vi.fn(),
  write: vi.fn(),
  upsert: vi.fn(),
}));
vi.mock('$lib/db', () => ({ db: {} }));
vi.mock('$lib/server/access', () => ({ isOwnerEmail: (e: string) => e === 'owner@example.test' }));
vi.mock('$lib/secrets/key-requests.server', async (original) => ({
  failureKind: (await original<typeof import('$lib/secrets/key-requests.server')>()).failureKind,
  saveRequestedKey: h.save,
  refuseRequestedKey: h.refuse,
  writeNewCredential: h.write,
}));
vi.mock('$lib/secrets/registry', async (original) => ({ ...(await original<typeof import('$lib/secrets/registry')>()), upsertSecret: h.upsert }));

const { POST } = await import('./+server');

const PLANTED = 'PLANTED-77aa0b1c2d3e-key';
const post = async (body: unknown, email: string | null = 'owner@example.test') => {
  const res = (await POST({
    request: new Request('http://localhost/api/admin/apis/secrets', { method: 'POST', body: JSON.stringify(body) }),
    locals: { auth: async () => (email ? { user: { email } } : null) },
  } as never)) as Response;
  return { status: res.status, text: await res.text() };
};

let said: string[];
beforeEach(() => {
  for (const fn of [h.save, h.refuse, h.write, h.upsert]) fn.mockReset();
  h.save.mockResolvedValue({ ok: true, handle: 'truelayer-oauth', text: 'Saved. jkai is carrying on.' });
  h.refuse.mockResolvedValue({ ok: true, handle: null, text: 'Turned down.' });
  said = [];
  vi.spyOn(console, 'error').mockImplementation((...a) => void said.push(a.map(String).join(' ')));
});
afterEach(() => vi.restoreAllMocks());

describe('the chat\'s form', () => {
  const form = { jobId: 'j', requestId: 'r', fields: { client_secret: PLANTED } };

  it('hands over what was typed and answers with a handle and a sentence', async () => {
    const res = await post(form);
    expect(h.save).toHaveBeenCalledWith({ jobId: 'j', requestId: 'r', fields: { client_secret: PLANTED } }, 'main:web');
    expect(res).toEqual({ status: 200, text: JSON.stringify({ ok: true, handle: 'truelayer-oauth', text: 'Saved. jkai is carrying on.' }) });
  });

  it('says no through the same door', async () => {
    expect((await post({ jobId: 'j', requestId: 'r', refuse: true })).status).toBe(200);
    expect(h.refuse).toHaveBeenCalledWith({ jobId: 'j', requestId: 'r' }, 'main:web');
    expect(h.save).not.toHaveBeenCalled();
  });

  it('passes a refusal on as it is written', async () => {
    h.save.mockResolvedValue({ ok: false, status: 409, error: 'That request has closed.' });
    expect(await post(form)).toEqual({ status: 409, text: JSON.stringify({ error: 'That request has closed.' }) });
  });

  it('refuses a page that says where the key should go, and one with no turn, without repeating either', async () => {
    for (const body of [{ ...form, allowedHosts: [PLANTED] }, { ...form, handle: PLANTED }, { requestId: 'r', fields: form.fields }, { jobId: 'j', requestId: 7 }]) {
      const res = await post(body);
      expect(res.status).toBe(400);
      expect(res.text).not.toContain(PLANTED);
    }
    expect(h.save).not.toHaveBeenCalled();
  });

  it('is the owner\'s, signed in, and nobody else\'s', async () => {
    for (const email of [null, 'someone@example.test']) expect((await post(form, email)).status).toBe(403);
    expect(h.save).not.toHaveBeenCalled();
  });
});

describe('the register\'s own forms', () => {
  it('do not put a database error on the page or in the log: its text has the query\'s values in it', async () => {
    const failed = Object.assign(new Error(`Failed query: insert … params: enc:${PLANTED},${PLANTED.slice(-4)}`), { cause: { code: '57P01' } });
    h.write.mockRejectedValue(failed);
    h.upsert.mockRejectedValue(failed);
    for (const body of [{ provider: 'openrouteservice', fields: { value: PLANTED } }, { handle: 'x', source: 'vault', value: PLANTED, injection: { kind: 'bearer' }, allowedHosts: ['api.example.com'] }]) {
      const res = await post(body);
      expect(res.status).toBe(500);
      expect(res.text + said.join()).not.toContain('PLANTED');
    }
    expect(said).toEqual(['[keys] the credential register failed (Error 57P01)', '[keys] the credential register failed (Error 57P01)']);
  });
});
