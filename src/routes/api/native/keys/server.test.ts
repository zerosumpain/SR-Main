// The phone's private form. The signature is a real one, made here with a key
// standing in for the Secure Enclave, so the words that are signed are checked
// as well as the fact that something was.

import { generateKeyPairSync, sign } from 'node:crypto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { presenceStatement } from '$lib/security/presence-proof';

const h = vi.hoisted(() => ({
  device: { id: '6f1c0b3e-1111-4222-8333-944455556666', ownerEmail: 'owner@example.test' } as { id: string; ownerEmail: string } | null,
  key: null as string | null,
  save: vi.fn(),
  refuse: vi.fn(),
  repair: vi.fn(),
}));
vi.mock('$env/dynamic/private', () => ({ env: { AUTH_ALLOWED_EMAILS: 'owner@example.test' } }));
vi.mock('$lib/db', () => ({ db: { select: () => ({ from: () => ({ where: () => ({ limit: async () => [{ key: h.key }] }) }) }) } }));
vi.mock('$lib/server/native-auth', () => ({ identifyDevice: async () => h.device, touchDevice: async () => undefined }));
vi.mock('$lib/server/native-gate', () => ({ nativeViewAs: async () => ({ kind: 'self' }), actAsDeviceOwner: () => undefined, actAsDeviceMember: () => undefined }));
vi.mock('$lib/server/grants', () => ({ loadMember: async () => null }));
vi.mock('$lib/secrets/key-requests.server', () => ({ saveRequestedKey: h.save, refuseRequestedKey: h.refuse }));
vi.mock('$lib/connectors/repair.server', () => ({ repairConnection: h.repair }));

const { POST } = await import('./+server');

const PLANTED = 'PLANTED-90ab12cd34ef';
const { publicKey, privateKey } = generateKeyPairSync('ec', { namedCurve: 'P-256' });
const jwk = publicKey.export({ format: 'jwk' });
const faceId = (subject: string, action = 'key', at = Date.now()) => ({
  at,
  sig: sign('sha256', Buffer.from(presenceStatement(action, subject, at)!), { key: privateKey, dsaEncoding: 'ieee-p1363' }).toString('base64url'),
});

const send = async (body: unknown) => {
  const url = new URL('http://localhost/api/native/keys');
  const request = new Request(url, { method: 'POST', body: typeof body === 'string' ? body : JSON.stringify(body) });
  const res = (await POST({ request, url, locals: {} } as never)) as Response;
  const text = await res.text();
  return { status: res.status, body: JSON.parse(text) as Record<string, unknown>, text };
};

const TURN = { jobId: 'job-1', requestId: 'req-1' };
const CALENDAR = 'integration:apple-calendar:0b6b7a0e-3d5f-4a8f-9a5a-0f1f2f3f4f5f';
let said: string[];

beforeEach(() => {
  h.device = { id: crypto.randomUUID(), ownerEmail: 'owner@example.test' };
  h.key = Buffer.concat([Buffer.from([4]), Buffer.from(jwk.x!, 'base64url'), Buffer.from(jwk.y!, 'base64url')]).toString('base64url');
  for (const fn of [h.save, h.refuse, h.repair]) fn.mockReset();
  h.save.mockResolvedValue({ ok: true, handle: 'truelayer-oauth', text: 'Saved. jkai is carrying on.' });
  h.refuse.mockResolvedValue({ ok: true, handle: null, text: 'Turned down.' });
  h.repair.mockResolvedValue({ ok: true, text: 'Apple accepted it.' });
  said = [];
  for (const level of ['error', 'warn', 'log', 'info'] as const) vi.spyOn(console, level).mockImplementation((...a) => void said.push(a.map(String).join(' ')));
});
afterEach(() => {
  vi.restoreAllMocks();
  expect(said.join('\n')).not.toContain('PLANTED');
});
const untouched = () => { for (const fn of [h.save, h.refuse, h.repair]) expect(fn).not.toHaveBeenCalled(); };

describe('a key jkai asked for', () => {
  it('is stored once Face ID has said yes to that request', async () => {
    const res = await send({ ...TURN, fields: { value: PLANTED }, presence: faceId('job-1:req-1') });
    expect(res).toMatchObject({ status: 200, body: { ok: true, text: 'Saved. jkai is carrying on.' } });
    expect(h.save).toHaveBeenCalledWith({ ...TURN, fields: { value: PLANTED } }, 'main:phone');
  });

  it('is not stored without Face ID, or with a yes to something else', async () => {
    for (const presence of [undefined, { at: Date.now(), sig: 'x' }, faceId('job-1:req-2'), faceId('job-1:req-1', 'confirm'), faceId('job-1:req-1', 'key', Date.now() - 6 * 60_000)]) {
      const res = await send({ ...TURN, fields: { value: PLANTED }, presence });
      expect(res.status).toBe(403);
      expect(res.body.reason).toBeTruthy();
      expect(res.text).not.toContain('PLANTED');
    }
    h.key = null;
    expect((await send({ ...TURN, fields: { value: PLANTED }, presence: faceId('job-1:req-1') })).body.reason).toBe('no-key');
    untouched();
  });

  it('is turned down with nothing but the word no', async () => {
    expect((await send({ ...TURN, refuse: true })).status).toBe(200);
    expect(h.refuse).toHaveBeenCalledWith(TURN, 'main:phone');
    expect(h.save).not.toHaveBeenCalled();
  });

  it('passes on why it could not be', async () => {
    h.save.mockResolvedValue({ ok: false, status: 409, error: 'That request has closed.' });
    expect(await send({ ...TURN, fields: {}, presence: faceId('job-1:req-1') })).toMatchObject({ status: 409, body: { error: 'That request has closed.' } });
  });
});

describe('a connection that needs one again', () => {
  it('is repaired once Face ID has said yes to that connection', async () => {
    const res = await send({ connection: CALENDAR, fields: { password: PLANTED }, presence: faceId(CALENDAR) });
    expect(res).toMatchObject({ status: 200, body: { ok: true, text: 'Apple accepted it.' } });
    expect(h.repair).toHaveBeenCalledWith({ connection: CALENDAR, fields: { password: PLANTED } });
    expect((await send({ connection: CALENDAR, fields: { password: PLANTED }, presence: faceId('openrouter') })).status).toBe(403);
    expect(h.repair).toHaveBeenCalledTimes(1);
  });

  it('is not a door to knock on all day', async () => {
    h.repair.mockResolvedValue({ ok: false, status: 422, error: 'Apple did not accept that.' });
    const seen: number[] = [];
    for (let i = 0; i < 8; i++) seen.push((await send({ connection: CALENDAR, fields: { password: PLANTED }, presence: faceId(CALENDAR) })).status);
    expect(seen).toEqual([422, 422, 422, 422, 422, 422, 429, 429]);
  });

  it('cannot be refused, because nobody asked', async () => {
    expect((await send({ connection: CALENDAR, refuse: true })).status).toBe(400);
    untouched();
  });
});

describe('anything else', () => {
  it('is refused without repeating it', async () => {
    for (const body of [
      `{"fields":{"value":"${PLANTED}"`, // cut off on the way: the parser's own message quotes it
      [PLANTED], 'null', { ...TURN, connection: CALENDAR, fields: { value: PLANTED } }, { jobId: 'job-1', fields: { value: PLANTED } },
      { ...TURN, fields: { value: PLANTED }, handle: PLANTED, presence: faceId('job-1:req-1') }, { ...TURN, refuse: PLANTED }, { ...TURN, refuse: true, fields: { value: PLANTED } }, {},
    ]) {
      const res = await send(body);
      expect(res.status).toBe(400);
      expect(res.text).not.toContain('PLANTED');
    }
    untouched();
  });

  it('and nobody but the owner’s own phone is heard at all', async () => {
    h.device = null;
    expect((await send({ ...TURN, refuse: true })).status).toBe(401);
    h.device = { id: 'x', ownerEmail: 'someone@example.test' };
    expect((await send({ ...TURN, refuse: true })).status).toBe(403);
    untouched();
  });
});
