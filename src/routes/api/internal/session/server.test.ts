import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * The session authority's claims: what the edge gateway signs for Drive (the
 * member's principal, drive level, grants and visible names) and for the
 * project apps (the visibility/share decision). The database is a queue of
 * answers; each test says what the rows hold in the order the code asks.
 */

const state = vi.hoisted(() => ({
  queue: [] as unknown[],
  ops: [] as string[],
  email: null as string | null,
  allowed: new Set<string>(),
  driveOpen: true,
  shareValid: false,
  sharePass: null as string | null,
  sharePack: null as string | null,
  shareRow: null as { id: string; label: string | null } | null,
  shareCalls: [] as [string, string][],
  shareVisits: [] as unknown[],
  shareCounted: [] as boolean[],
  deviceLive: true,
  deviceAsked: [] as [string, string][],
}));

vi.mock('$lib/db', () => {
  const chain = (op: string) => {
    state.ops.push(op);
    let settled: Promise<unknown> | null = null;
    const proxy: object = new Proxy(
      {},
      {
        get(_, key) {
          if (key === 'then') {
            settled ??= (() => {
              const next = state.queue.shift();
              return next instanceof Error ? Promise.reject(next) : Promise.resolve(next ?? []);
            })();
            return (res: (v: unknown) => unknown, rej: (e: unknown) => unknown) => settled!.then(res, rej);
          }
          return () => proxy;
        },
      },
    );
    return proxy;
  };
  return { db: { select: () => chain('select'), update: () => chain('update') } };
});
vi.mock('$env/dynamic/private', () => ({
  env: {
    AUTH_SECRET: 's'.repeat(40),
    AUTH_ALLOWED_EMAILS: 'owner@x.test',
    SESSION_INTROSPECTION_KEYS: JSON.stringify({
      'sr-drive': 'd'.repeat(40),
      'sr-policy-engine': 'p'.repeat(40),
      'sr-health': 'h'.repeat(40),
      'sr-supply-chain-monitor': 'm'.repeat(40),
      'sr-local-plan-navigator': 'l'.repeat(40),
      'sr-wildmind': 'w'.repeat(40),
      'sr-casebook': 'c'.repeat(40),
      'sr-national-curriculum': 'k'.repeat(40),
      'sr-spine': 'n'.repeat(40),
    }),
  },
}));
vi.mock('$lib/server/session-introspection', async (importOriginal) => ({
  ...(await importOriginal<typeof import('$lib/server/session-introspection')>()),
  browserSessionEmail: async () => state.email,
}));
vi.mock('$lib/server/access', async (importOriginal) => ({
  ...(await importOriginal<typeof import('$lib/server/access')>()),
  isEmailAllowedToSignIn: async (e: string) => e === 'owner@x.test' || state.allowed.has(e),
}));
vi.mock('$lib/server/view-as', () => ({
  verifyViewAs: (_s: string, _owner: string, value: string | undefined) =>
    value === 'signed-for-ada' ? { email: 'ada@x.test', expiresAt: 0 } : null,
}));
vi.mock('$lib/projects/shares', () => ({
  shareCookieName: (key: string) => `psh_${key}`,
  validateProjectShare: async (key: string, token: string, visit: unknown, count = true) => {
    state.shareCalls.push([key, token]);
    state.shareVisits.push(visit);
    state.shareCounted.push(count);
    return state.shareValid ? { ...(state.shareRow ?? {}), passwordHash: state.sharePass, pack: state.sharePack } : null;
  },
}));
vi.mock('$lib/access/catalogue', async (importOriginal) => {
  const real = await importOriginal<typeof import('$lib/access/catalogue')>();
  return {
    ...real,
    isOpenPermission: (p: string) => (p.startsWith('drive:') ? state.driveOpen : real.isOpenPermission(p as never)),
  };
});

vi.mock('$lib/server/native-auth', () => ({
  isDeviceLive: async (id: string, email: string) => { state.deviceAsked.push([id, email]); return state.deviceLive; },
}));

const { POST } = await import('./+server');
const { signAppWebSession } = await import('$lib/server/app-web-session');
const DEVICE = '0b9d8c1e-1111-4a2b-9c3d-123456789abc';
const appCookie = (email = 'owner@x.test', audience = 'sr-wildmind') =>
  `sr_app_session=${signAppWebSession('s'.repeat(40), { audience, email, deviceId: DEVICE }).value}`;

function call(audience: string, key: string, extra: Record<string, string> = {}) {
  const request = new Request('http://127.0.0.1/api/internal/session', {
    method: 'POST',
    headers: { authorization: `Bearer ${key}`, 'x-sr-session-audience': audience, ...extra },
  });
  return POST({ request } as never) as Promise<Response>;
}

const memberRow = (over: Record<string, unknown> = {}) => ({
  role: 'guest', groups: [], grants: ['drive:all'], principalId: 'u_ada', label: 'Ada', ...over,
});

beforeEach(() => {
  state.queue.length = 0;
  state.ops.length = 0;
  state.email = null;
  state.allowed = new Set(['ada@x.test', 'bo@x.test']);
  state.driveOpen = true;
  state.shareValid = false;
  state.sharePass = null;
  state.sharePack = null;
  state.shareRow = null;
  state.shareCalls.length = 0;
  state.shareVisits.length = 0;
  state.shareCounted.length = 0;
  state.deviceLive = true;
  state.deviceAsked.length = 0;
});

describe('session authority claims', () => {
  it('refuses a caller without its own audience key', async () => {
    expect((await call('sr-drive', 'p'.repeat(40))).status).toBe(401);
    expect((await call('sr-drive', 'short')).status).toBe(401);
    expect(state.ops).toHaveLength(0);
  });

  it('gives Drive a member principal, level, grants and the names they may see', async () => {
    state.email = 'ada@x.test';
    state.queue.push([memberRow()], [{ id: 'u_ada', label: 'Ada' }, { id: 'u_bo', label: 'Bo' }, { id: 'bad id', label: 'x' }]);
    const body = await (await call('sr-drive', 'd'.repeat(40))).json();
    expect(body.email).toBe('ada@x.test');
    expect(body.claims).toEqual({
      pid: 'u_ada',
      drive: { level: 'all', grants: ['drive:all'], people: { u_ada: 'Ada', u_bo: 'Bo' } },
    });
    expect(state.ops.every((op) => op === 'select')).toBe(true);
  });

  it('a self-level member learns only their own name', async () => {
    state.email = 'ada@x.test';
    state.queue.push([memberRow({ grants: ['drive:self'] })]);
    const body = await (await call('sr-drive', 'd'.repeat(40))).json();
    expect(body.claims.drive).toEqual({ level: 'self', grants: ['drive:self'], people: { u_ada: 'Ada' } });
    expect(state.ops).toEqual(['select']);
  });

  it('no drive claims for the owner, a closed drive, a missing principal, or another audience', async () => {
    state.email = 'owner@x.test';
    expect((await (await call('sr-drive', 'd'.repeat(40))).json()).claims).toEqual({});
    expect(state.ops).toHaveLength(0);

    state.email = 'ada@x.test';
    state.driveOpen = false;
    state.queue.push([memberRow()]);
    expect((await (await call('sr-drive', 'd'.repeat(40))).json()).claims).toEqual({});

    state.driveOpen = true;
    state.queue.push([memberRow({ principalId: null })]);
    expect((await (await call('sr-drive', 'd'.repeat(40))).json()).claims).toEqual({});

    state.ops.length = 0;
    expect((await (await call('sr-health', 'h'.repeat(40))).json()).claims).toEqual({});
    expect(state.ops).toHaveLength(0);
  });

  it('a failed member lookup is no claim, never a grant', async () => {
    state.email = 'ada@x.test';
    state.queue.push(new Error('db down'));
    const res = await call('sr-drive', 'd'.repeat(40));
    expect(res.status).toBe(200);
    expect((await res.json()).claims).toEqual({});
  });

  it('view-as: the owner viewing as a member receives that member\'s claims', async () => {
    state.email = 'owner@x.test';
    state.queue.push([memberRow({ grants: ['drive:self'] })]);
    const body = await (await call('sr-drive', 'd'.repeat(40), { cookie: 'sr_view_as=signed-for-ada' })).json();
    expect(body.viewingAs).toBe('ada@x.test');
    expect(body.claims.pid).toBe('u_ada');
  });

  it('decides a public project without a session or a share', async () => {
    state.queue.push([]); // no visibility row: policy-engine defaults public
    const body = await (await call('sr-policy-engine', 'p'.repeat(40))).json();
    expect(body).toEqual({ email: null, viewingAs: null, claims: { project: { key: 'policy-engine', access: 'public' } } });
    expect(state.shareCalls).toHaveLength(0);
  });

  it('a private project: owner preview, URL share before cookie, otherwise none', async () => {
    const priv = [{ projectKey: 'policy-engine', isPublic: false }];
    state.email = 'owner@x.test';
    state.queue.push(priv);
    expect((await (await call('sr-policy-engine', 'p'.repeat(40))).json()).claims.project.access).toBe('owner');

    state.email = 'bo@x.test';
    state.queue.push(priv);
    expect((await (await call('sr-policy-engine', 'p'.repeat(40))).json()).claims.project.access).toBe('none');

    state.email = null;
    state.shareValid = true;
    state.queue.push(priv);
    const viaUrl = await call('sr-policy-engine', 'p'.repeat(40), {
      'x-sr-session-share': 'url-token', cookie: 'psh_policy-engine=cookie-token',
    });
    expect((await viaUrl.json()).claims.project.access).toBe('share');
    expect(state.shareCalls.at(-1)).toEqual(['policy-engine', 'url-token']);

    state.queue.push(priv);
    await call('sr-policy-engine', 'p'.repeat(40), { cookie: 'a=b; psh_policy-engine=cookie-token' });
    expect(state.shareCalls.at(-1)).toEqual(['policy-engine', 'cookie-token']);

    state.shareValid = false;
    state.queue.push(priv);
    expect((await (await call('sr-policy-engine', 'p'.repeat(40), { 'x-sr-session-share': 'stale' })).json()).claims.project.access).toBe('none');
  });

  it('a Supply Chain Monitor share link is checked against its own, private-by-default project', async () => {
    state.shareValid = true;
    state.queue.push([]); // no visibility row: private by default
    const body = await (await call('sr-supply-chain-monitor', 'm'.repeat(40), { 'x-sr-session-share': 'tok' })).json();
    expect(body.claims.project).toEqual({ key: 'supply-chain-monitor', access: 'share' });
    expect(state.shareCalls.at(-1)).toEqual(['supply-chain-monitor', 'tok']);

    state.shareValid = false;
    state.queue.push([]);
    expect((await (await call('sr-supply-chain-monitor', 'm'.repeat(40))).json()).claims.project.access).toBe('none');
  });

  it('a Local Plan Navigator share link is checked against its own, private-by-default project', async () => {
    state.shareValid = true;
    state.queue.push([]); // no visibility row: private by default
    const body = await (await call('sr-local-plan-navigator', 'l'.repeat(40), { cookie: 'psh_local-plan-navigator=lpn-token' })).json();
    expect(body.claims.project).toEqual({ key: 'local-plan-navigator', access: 'share' });
    expect(state.shareCalls.at(-1)).toEqual(['local-plan-navigator', 'lpn-token']);

    state.shareValid = false;
    state.queue.push([]);
    expect((await (await call('sr-local-plan-navigator', 'l'.repeat(40))).json()).claims.project.access).toBe('none');
  });

  it('a Wildmind share link is checked against its own, private-by-default project', async () => {
    state.email = null;
    state.shareValid = true;
    state.queue.push([]); // no visibility row: private by default
    const body = await (await call('sr-wildmind', 'w'.repeat(40), { 'x-sr-session-share': 'wm-token' })).json();
    expect(body.email).toBeNull();
    expect(body.claims.project).toEqual({ key: 'wildmind', access: 'share' });
    expect(state.shareCalls.at(-1)).toEqual(['wildmind', 'wm-token']);

    state.queue.push([]);
    await call('sr-wildmind', 'w'.repeat(40), { cookie: 'psh_wildmind=wm-cookie' });
    expect(state.shareCalls.at(-1)).toEqual(['wildmind', 'wm-cookie']);

    state.shareValid = false;
    state.queue.push([]);
    expect((await (await call('sr-wildmind', 'w'.repeat(40), { 'x-sr-session-share': 'stale' })).json()).claims.project.access).toBe('none');
  });

  it('Casebook asks about its own, private-by-default project, and only that one', async () => {
    state.email = null;
    state.shareValid = true;
    state.queue.push([]); // no visibility row: private by default
    const shared = await (await call('sr-casebook', 'c'.repeat(40), { 'x-sr-session-share': 'cb-token' })).json();
    expect(shared.claims.project).toEqual({ key: 'casebook', access: 'share' });
    expect(state.shareCalls.at(-1)).toEqual(['casebook', 'cb-token']);

    state.shareValid = false;
    state.queue.push([]);
    expect((await (await call('sr-casebook', 'c'.repeat(40))).json()).claims.project).toEqual({ key: 'casebook', access: 'none' });
  });

  it('the National Curriculum Explorer asks about its own, public-by-default project', async () => {
    state.email = null;
    state.queue.push([]); // no visibility row: public by default
    const open = await (await call('sr-national-curriculum', 'k'.repeat(40))).json();
    expect(open.claims.project).toEqual({ key: 'national-curriculum', access: 'public' });

    state.queue.push([{ projectKey: 'national-curriculum', isPublic: false }]);
    expect((await (await call('sr-national-curriculum', 'k'.repeat(40))).json()).claims.project).toEqual({ key: 'national-curriculum', access: 'none' });
  });

  it('a Spine share carries its link\'s password verifier as pass, and only a share does', async () => {
    const verifier = 'scrypt$' + 'a'.repeat(22) + '$' + 'b'.repeat(43);
    state.shareValid = true;
    state.sharePass = verifier;
    state.queue.push([]); // no visibility row: private by default
    const body = await (await call('sr-spine', 'n'.repeat(40), { 'x-sr-session-share': 'sp-token' })).json();
    expect(body.claims.project).toEqual({ key: 'spine', access: 'share', pass: verifier });

    // A link with no password: no pass key at all, exactly as before.
    state.sharePass = null;
    state.queue.push([]);
    const open = await (await call('sr-spine', 'n'.repeat(40), { 'x-sr-session-share': 'sp-token' })).json();
    expect(open.claims.project).toEqual({ key: 'spine', access: 'share' });
    expect('pass' in open.claims.project).toBe(false);

    // The owner previewing is not a share, so never learns a verifier.
    state.email = 'owner@x.test';
    state.sharePass = verifier;
    state.queue.push([]);
    const owner = await (await call('sr-spine', 'n'.repeat(40), { 'x-sr-session-share': 'sp-token' })).json();
    expect(owner.claims.project).toEqual({ key: 'spine', access: 'owner' });
  });

  it('a Spine share carries its link\'s pack, beside any password, and only a share does', async () => {
    const verifier = 'scrypt$' + 'a'.repeat(22) + '$' + 'b'.repeat(43);
    state.shareValid = true;
    state.sharePack = 'school';
    state.queue.push([]);
    const school = await (await call('sr-spine', 'n'.repeat(40), { 'x-sr-session-share': 'sp-token' })).json();
    expect(school.claims.project).toEqual({ key: 'spine', access: 'share', pack: 'school' });

    state.sharePass = verifier;
    state.queue.push([]);
    const both = await (await call('sr-spine', 'n'.repeat(40), { 'x-sr-session-share': 'sp-token' })).json();
    expect(both.claims.project).toEqual({ key: 'spine', access: 'share', pass: verifier, pack: 'school' });

    // A link with no pack: no pack key, so the app opens its default.
    state.sharePass = null;
    state.sharePack = null;
    state.queue.push([]);
    const plain = await (await call('sr-spine', 'n'.repeat(40), { 'x-sr-session-share': 'sp-token' })).json();
    expect('pack' in plain.claims.project).toBe(false);

    // The owner is never pinned to a link's pack.
    state.email = 'owner@x.test';
    state.sharePack = 'school';
    state.queue.push([]);
    const owner = await (await call('sr-spine', 'n'.repeat(40), { 'x-sr-session-share': 'sp-token' })).json();
    expect(owner.claims.project).toEqual({ key: 'spine', access: 'owner' });
  });

  it('says which link it was for the gateway alone: outside the signed claims, never the token', async () => {
    state.shareValid = true;
    state.shareRow = { id: '3f9a2c1b-0000-4000-8000-000000000000', label: 'DfE team' };
    state.queue.push([]);
    const shared = await (await call('sr-spine', 'n'.repeat(40), { 'x-sr-session-share': 'sp-token' })).json();
    expect(shared.analytics).toEqual({ share: { ref: '3f9a2c1b', label: 'DfE team' } });
    expect(shared.claims.project).toEqual({ key: 'spine', access: 'share' });
    expect(JSON.stringify(shared)).not.toContain('sp-token');

    // Not a share, no attribution.
    state.email = 'owner@x.test';
    state.queue.push([]);
    const owner = await (await call('sr-spine', 'n'.repeat(40), { 'x-sr-session-share': 'sp-token' })).json();
    expect('analytics' in owner).toBe(false);
  });

  it('hands the gateway\'s visitor headers to the share check, hashed and labelled, never raw', async () => {
    state.shareValid = true;
    state.queue.push([]);
    const id = 'AbCdEfGhIjKlMnOpQrStUv';
    const ua = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1';
    const body = await (await call('sr-spine', 'n'.repeat(40), {
      'x-sr-session-share': 'sp-token',
      'x-sr-session-visitor': id,
      'x-sr-session-visit': '1',
      'x-sr-session-client': '::ffff:198.51.100.7',
      'x-sr-session-agent': ua,
      'x-sr-session-country': 'GB',
    })).json();
    expect(body.claims.project.access).toBe('share');
    expect(state.shareVisits).toHaveLength(1);
    const visit = state.shareVisits[0] as Record<string, unknown>;
    expect(visit).toMatchObject({ open: true, agent: 'Safari · iPhone', country: 'GB' });
    expect(visit.visitorHash).toMatch(/^[0-9a-f]{32}$/);
    expect(visit.networkHash).toMatch(/^[0-9a-f]{16}$/);
    const passed = JSON.stringify(visit);
    for (const raw of [id, '198.51.100', 'Mozilla']) expect(passed).not.toContain(raw);

    // An older gateway says nothing: every request counts, no one is told apart.
    state.queue.push([]);
    await call('sr-spine', 'n'.repeat(40), { 'x-sr-session-share': 'sp-token' });
    expect(state.shareVisits[1]).toEqual({ open: null, visitorHash: null, networkHash: '', agent: null, country: null, referrer: null, path: null });
    expect(state.shareCounted).toEqual([true, true]);
  });

  it('the owner viewing as a member who holds a share link is answered as that member, and not counted', async () => {
    state.email = 'owner@x.test';
    state.shareValid = true;
    state.queue.push([]);
    const body = await (await call('sr-spine', 'n'.repeat(40), {
      cookie: 'sr_view_as=signed-for-ada; psh_spine=sp-token',
      'x-sr-session-visitor': 'AbCdEfGhIjKlMnOpQrStUv',
      'x-sr-session-visit': '1',
    })).json();
    expect(body.viewingAs).toBe('ada@x.test');
    expect(body.claims.project.access).toBe('share');
    expect(state.shareCounted).toEqual([false]);

    // Ada herself, with the same link, is.
    state.email = 'ada@x.test';
    state.queue.push([]);
    await call('sr-spine', 'n'.repeat(40), { cookie: 'psh_spine=sp-token', 'x-sr-session-visit': '1' });
    expect(state.shareCounted).toEqual([false, true]);
  });

  it('only ever answers for the audience\'s own project, and an outage is a 503', async () => {
    state.queue.push([]);
    const body = await (await call('sr-policy-engine', 'p'.repeat(40), { 'x-sr-session-project': 'dfe-data-strategy' })).json();
    expect(body.claims.project.key).toBe('policy-engine');
    state.queue.push(new Error('db down'));
    expect((await call('sr-policy-engine', 'p'.repeat(40))).status).toBe(503);
  });

  it('the app\'s web-view cookie is the owner, to Wildmind only, while the phone is paired', async () => {
    state.queue.push([]);
    const body = await (await call('sr-wildmind', 'w'.repeat(40), { cookie: appCookie() })).json();
    expect(body.email).toBe('owner@x.test');
    expect(body.viewingAs).toBeNull();
    expect(body.claims.project.access).toBe('owner');
    expect(state.deviceAsked).toEqual([[DEVICE, 'owner@x.test']]);

    // Another audience presented the same cookie: nobody.
    const drive = await (await call('sr-drive', 'd'.repeat(40), { cookie: appCookie() })).json();
    expect(drive.email).toBeNull();

    // The phone was revoked: nobody.
    state.deviceLive = false;
    state.queue.push([]);
    expect((await (await call('sr-wildmind', 'w'.repeat(40), { cookie: appCookie() })).json()).email).toBeNull();
  });

  it('a read pass is the owner viewing as himself, to its own audience, and nobody once a person is signed in', async () => {
    const { signReadPass } = await import('$lib/server/app-read-pass');
    const cookie = (email: string, audience = 'sr-casebook', now = Date.now()) => ({ cookie: `sr_app_session=${signReadPass('s'.repeat(40), audience, email, now)}` });
    state.queue.push([{ isPublic: false }]);
    const ok = await (await call('sr-casebook', 'c'.repeat(40), cookie('owner@x.test'))).json();
    // viewingAs is what makes every gateway refuse a write.
    expect(ok).toMatchObject({ email: 'owner@x.test', viewingAs: 'owner@x.test', claims: { project: { key: 'casebook', access: 'owner' } } });
    expect(state.deviceAsked).toEqual([]);
    const nobody = { email: null, viewingAs: null };
    expect(await (await call('sr-wildmind', 'w'.repeat(40), cookie('owner@x.test'))).json()).toMatchObject(nobody);
    expect(await (await call('sr-casebook', 'c'.repeat(40), cookie('ada@x.test'))).json()).toMatchObject(nobody);
    expect(await (await call('sr-casebook', 'c'.repeat(40), cookie('owner@x.test', 'sr-casebook', Date.now() - 61_000))).json()).toMatchObject(nobody);
    expect(await (await call('sr-drive', 'd'.repeat(40), cookie('owner@x.test'))).json()).toMatchObject(nobody);
    state.email = 'ada@x.test';
    expect(await (await call('sr-casebook', 'c'.repeat(40), cookie('owner@x.test'))).json()).toMatchObject({ email: 'ada@x.test', viewingAs: null });
  });

  it('the app cookie never makes a non-owner anyone, and a browser session comes first', async () => {
    state.queue.push([]);
    expect((await (await call('sr-wildmind', 'w'.repeat(40), { cookie: appCookie('ada@x.test') })).json()).email).toBeNull();
    expect(state.deviceAsked).toHaveLength(0);

    state.email = 'bo@x.test';
    state.queue.push([]);
    expect((await (await call('sr-wildmind', 'w'.repeat(40), { cookie: appCookie() })).json()).email).toBe('bo@x.test');
  });
});
