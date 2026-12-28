import { describe, expect, it, vi } from 'vitest';

// The bug class: a handler the hook lets through BEFORE its owner gate (an
// exact-path service bypass) then asks "is anyone signed in?" instead of "is
// this the owner?" — so a friend's guest session unlocked it. Found by the
// 2026-09-27 pre-invite audit on the Home Assistant backfill and the research
// maintenance lane, among others.
// Each case: owner allowed, guest refused.

const OWNER = 'owner@example.test';
const GUEST = 'friend@example.test';

vi.mock('$env/dynamic/private', () => ({ env: { AUTH_ALLOWED_EMAILS: OWNER } }));
vi.mock('$lib/db', () => ({ db: {} }));
vi.mock('$lib/home/presence/backfill', () => ({
  DEFAULT_BACKFILL_DAYS: 30,
  backfillFromHomeAssistant: async () => {
    throw new Error('reached the backfill');
  },
}));
vi.mock('$lib/home/presence/places', () => ({ refreshPlaces: async () => ({}) }));
const locals = (email: string) => ({ auth: async () => ({ user: { email }, expires: '' }) }) as unknown as App.Locals;
const post = () => new Request('https://x.test/', { method: 'POST', body: '{}' });

describe('an owner-or-service endpoint refuses a guest session', () => {
  it('research maintenance', async () => {
    const { isMaintenanceAuthorized } = await import('./maintenance-auth');
    expect(await isMaintenanceAuthorized(post(), locals(OWNER))).toBe(true);
    expect(await isMaintenanceAuthorized(post(), locals(GUEST))).toBe(false);
  });

  it('the Home Assistant backfill', async () => {
    const { POST } = await import('../../routes/api/daydream/backfill/+server');
    const res = (await POST({ request: post(), locals: locals(GUEST) } as never)) as Response;
    expect(res.status).toBe(401);
    // The owner gets past the gate (the mocked backfill then fails, as a 500).
    const owner = (await POST({ request: post(), locals: locals(OWNER) } as never)) as Response;
    expect(owner.status).not.toBe(401);
  });

});
