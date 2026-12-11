import { describe, expect, it, vi } from 'vitest';

// The run a share link opens, by hash; anything else is unknown.
const state = vi.hoisted(() => ({ shared: null as null | { id: string }, areaDenies: true }));
vi.mock('$lib/db', () => ({ db: {} }));
vi.mock('./share', async (orig) => {
  const real = await orig<typeof import('./share')>();
  return { ...real, findSharedSession: vi.fn(async (t: string) => (t === 'good-token-'.padEnd(43, 'x') ? state.shared : null)) };
});
vi.mock('$lib/server/area-scope', () => ({
  areaAccess: vi.fn(async () => {
    if (state.areaDenies) throw Object.assign(new Error('Forbidden'), { status: 403 });
    return { level: 'owner', own: 'owner' };
  }),
  canRead: () => true,
  canWrite: () => true,
}));

const { shareReadRequest, researchShareCookieName } = await import('./share');
const { requireResearchRead } = await import('./session-access.server');

const TOKEN = 'good-token-'.padEnd(43, 'x');
const jar = (v: Record<string, string>) => ({ get: (n: string) => v[n] });
const event = (cookies: Record<string, string>) => ({ locals: {} as App.Locals, cookies: jar(cookies) });

describe('research share reads', () => {
  it('the hook opens only GETs of the four read routes, and only with that run\'s cookie', () => {
    const c = `${researchShareCookieName('run1')}=${TOKEN}`;
    for (const r of ['data', 'stream', 'clusters', 'report']) expect(shareReadRequest('GET', `/api/deepdive/run1/${r}`, c)).toBe('run1');
    expect(shareReadRequest('POST', '/api/deepdive/run1/data', c)).toBeNull();
    expect(shareReadRequest('GET', '/api/deepdive/run1/chat', c)).toBeNull();
    expect(shareReadRequest('GET', '/api/deepdive/run1/report/regenerate', c)).toBeNull();
    expect(shareReadRequest('GET', '/api/deepdive/run1', c)).toBeNull();
    expect(shareReadRequest('GET', '/api/deepdive/run2/data', c)).toBeNull(); // another run's cookie
    expect(shareReadRequest('GET', '/api/deepdive/run1/data', null)).toBeNull();
    expect(shareReadRequest('GET', '/api/deepdive/run1/data', `${researchShareCookieName('run1')}=x`)).toBeNull();
  });

  it('the route reads the run for the holder of its live link, and 404s anything else', async () => {
    state.areaDenies = true;
    state.shared = { id: 'run1' };
    await expect(requireResearchRead(event({ [researchShareCookieName('run1')]: TOKEN }), 'run1')).resolves.toEqual({ session: { id: 'run1' } });
    // A live link for a DIFFERENT run does not open this one.
    await expect(requireResearchRead(event({ [researchShareCookieName('run2')]: TOKEN }), 'run2')).rejects.toMatchObject({ status: 404 });
    // A revoked or wrong token, or none at all.
    state.shared = null;
    await expect(requireResearchRead(event({ [researchShareCookieName('run1')]: TOKEN }), 'run1')).rejects.toMatchObject({ status: 404 });
    await expect(requireResearchRead(event({}), 'run1')).rejects.toMatchObject({ status: 404 });
  });
});
