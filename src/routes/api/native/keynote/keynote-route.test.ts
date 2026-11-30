import { beforeEach, describe, expect, it, vi } from 'vitest';

// The phone's keynote mode behind the real owner gate (`withDevice`), with the
// Casebook service lane stubbed. Every fixture is synthetic.

const OWNER = 'owner@example.test';

const h = vi.hoisted(() => ({
  identity: null as null | { id: string; ownerEmail: string; label: string | null; expiresAt: Date },
  env: {} as Record<string, string | undefined>,
  gets: [] as string[],
  posts: [] as { path: string; payload: unknown }[],
  answer: {} as unknown,
}));

vi.mock('$env/dynamic/private', () => ({ env: h.env }));
vi.mock('$app/environment', () => ({ dev: false }));
vi.mock('$lib/db', () => ({ db: {} }));
vi.mock('$lib/server/native-auth', () => ({
  identifyDevice: async () => h.identity,
  touchDevice: async () => {},
}));
vi.mock('$lib/server/access', () => ({ isOwnerEmail: (e: string | null | undefined) => (e ?? '').trim().toLowerCase() === OWNER }));
vi.mock('$lib/server/grants', () => ({ loadMember: async () => null }));
vi.mock('$lib/server/extracted-app', () => ({
  getFromExtracted: async (app: string, path: string) => {
    h.gets.push(`${app}${path}`);
    return h.answer;
  },
  postToExtracted: async (app: string, path: string, payload: unknown) => {
    h.posts.push({ path: `${app}${path}`, payload });
    return { ok: true };
  },
}));

const route = await import('./+server');
type Handler = (e: unknown) => Promise<Response>;

async function call(method: 'GET' | 'POST', query = '', body?: unknown) {
  const url = new URL(`https://site.test/api/native/keynote${query}`);
  const request = new Request(url, {
    method,
    headers: { authorization: `Bearer ${'x'.repeat(43)}`, 'content-type': 'application/json' },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  const handler = (method === 'GET' ? route.GET : route.POST) as unknown as Handler;
  const res = await handler({ request, url, locals: { auth: async () => null } });
  return { status: res.status, body: await res.json() };
}

const TALK = {
  live: true, slug: 'my-case', deck: 'k1', title: 'The talk', seq: 41, slide: 2, slides: 9, down: 1, proof: false,
  heading: 'The detail', notes: 'Tell the story.', cues: ['Say the number'], startedAt: 1796000000000, minutes: 20,
  traditional: true, canBack: true, canNext: true, secret: 'never forwarded',
};

beforeEach(() => {
  for (const k of Object.keys(h.env)) delete h.env[k];
  h.env.AUTH_ALLOWED_EMAILS = OWNER;
  h.identity = { id: 'dev-1', ownerEmail: OWNER, label: 'iPhone', expiresAt: new Date('2027-01-01T00:00:00Z') };
  h.gets = [];
  h.posts = [];
  h.answer = TALK;
});

describe('/api/native/keynote', () => {
  it("refuses a family member's phone", async () => {
    h.identity = { id: 'dev-2', ownerEmail: 'ann@example.test', label: 'iPhone', expiresAt: new Date('2027-01-01T00:00:00Z') };
    expect((await call('GET')).status).toBe(403);
    expect((await call('POST', '', { slug: 'a', deck: 'b', cmd: 'next' })).status).toBe(403);
    expect(h.gets.length + h.posts.length).toBe(0);
  });

  it('answers the talk in the contract shape, and passes a since on', async () => {
    const { status, body } = await call('GET', '?since=40');
    expect(status).toBe(200);
    expect(h.gets).toEqual(['casebook/projects/casebook/talk?since=40']);
    const { secret: _, ...want } = TALK;
    expect(body).toEqual(want);
  });

  it('says no talk when none is running, and ignores a since that is not a number', async () => {
    h.answer = { live: false };
    const { body } = await call('GET', '?since=abc');
    expect(body).toEqual({ live: false });
    expect(h.gets).toEqual(['casebook/projects/casebook/talk']);
  });

  it('sends next and back as the remote does, and refuses anything else', async () => {
    expect((await call('POST', '', { slug: 'my-case', deck: 'k1', cmd: 'next' })).body).toEqual({ ok: true });
    await call('POST', '', { slug: 'my-case', deck: 'k1', cmd: 'back' });
    expect(h.posts).toEqual([
      { path: 'casebook/projects/casebook/talk', payload: { slug: 'my-case', deck: 'k1', cmd: 'right' } },
      { path: 'casebook/projects/casebook/talk', payload: { slug: 'my-case', deck: 'k1', cmd: 'left' } },
    ]);
    expect((await call('POST', '', { slug: 'my-case', deck: 'k1', cmd: 'up' })).status).toBe(400);
    expect((await call('POST', '', { slug: '../x', deck: 'k1', cmd: 'next' })).status).toBe(400);
  });
});
