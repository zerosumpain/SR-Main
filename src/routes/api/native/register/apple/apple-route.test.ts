import { beforeEach, describe, expect, it, vi } from 'vitest';

// Sign in with Apple from the app. The owner gets a code for their own address
// only, and is told; an alias that resolves to them gets nothing.

const OWNER = 'john@example.test';
const RELAY = 'abc123@privaterelay.appleid.com';

const h = vi.hoisted(() => ({
  apple: null as { sub: string; email: string; privateEmail: boolean } | null,
  aliases: {} as Record<string, string>,
  requests: [] as string[],
  codes: [] as string[],
  notices: [] as string[],
  notifyFails: false,
}));

vi.mock('$env/dynamic/private', () => ({ env: { AUTH_SECRET: 'apple-test-secret'.padEnd(40, 'x') } }));
vi.mock('$lib/server/rate-limit', () => ({ rateLimit: () => ({ allowed: true, retryAfterMs: 0 }) }));
vi.mock('$lib/server/public-request-guard', () => ({ clientKey: () => 'test' }));
vi.mock('$lib/server/access', () => ({ isOwnerEmail: (e: string) => e === OWNER }));
vi.mock('$lib/server/native-auth', () => ({
  createPairingCode: async (e: string) => {
    h.codes.push(e);
    return { code: 'c'.repeat(43), expiresAt: new Date() };
  },
}));
vi.mock('$lib/server/notify', () => ({
  notifyOwner: async ({ title }: { title: string }) => {
    if (h.notifyFails) throw new Error('push is down');
    h.notices.push(title);
  },
}));
vi.mock('$lib/server/registration', () => ({
  verifyAppleIdentityToken: async () => h.apple,
  canonicalEmail: async (e: string) => h.aliases[e] ?? e,
  ensureAppRequest: async ({ email }: { email: string }) => {
    h.requests.push(email);
    return 'pending';
  },
}));

const { POST } = await import('./+server');

async function signIn(email: string | null): Promise<{ status: number; body: { code?: string; error?: string } }> {
  h.apple = email ? { sub: '001', email, privateEmail: email === RELAY } : null;
  const request = new Request('https://site.test/api/native/register/apple', {
    method: 'POST',
    body: JSON.stringify({ identityToken: 'a.b.c', nonce: 'n' }),
  });
  const res = await POST({ request, getClientAddress: () => '127.0.0.1' } as never);
  return { status: res.status, body: await res.json() };
}

beforeEach(() => {
  Object.assign(h, { apple: null, aliases: {}, requests: [], codes: [], notices: [], notifyFails: false });
});

describe('POST /api/native/register/apple', () => {
  it('connects the owner by their own address, files no request, and tells them', async () => {
    const { status, body } = await signIn(OWNER);
    expect(status).toBe(200);
    expect(body.code).toBe('c'.repeat(43));
    expect(h.codes).toEqual([OWNER]);
    expect(h.requests).toEqual([]);
    expect(h.notices).toHaveLength(1);
  });

  it('still connects the owner when the notice cannot be sent', async () => {
    h.notifyFails = true;
    expect((await signIn(OWNER)).status).toBe(200);
  });

  it('refuses an alias that resolves to the owner', async () => {
    h.aliases[RELAY] = OWNER;
    const { status, body } = await signIn(RELAY);
    expect(status).toBe(403);
    expect(body.error).toContain('Share My Email');
    expect(h.codes).toEqual([]);
  });

  it('refuses a token Apple did not vouch for', async () => {
    expect((await signIn(null)).status).toBe(401);
    expect(h.codes).toEqual([]);
  });

  it('records anyone else as a request, and tells the owner nothing here', async () => {
    expect((await signIn('sam@example.test')).status).toBe(200);
    expect(h.requests).toEqual(['sam@example.test']);
    expect(h.notices).toEqual([]);
  });
});
