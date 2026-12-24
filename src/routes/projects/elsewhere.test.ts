import { beforeEach, describe, expect, it, vi } from 'vitest';

// A project whose app has a host of its own is still a project here: the
// redirect must sit BEHIND the visibility check, or "private" would hide the
// card and leave the address open.
let visRows: { projectKey: string; isPublic: boolean }[] = [];
let email: string | null = null;
let shared = false;

vi.mock('$lib/db', () => ({
  db: { select: () => ({ from: () => ({ where: async () => visRows }) }) },
}));
vi.mock('$lib/jkai/sandbox', () => ({ getPublishedDir: () => '/nowhere' }));
vi.mock('$lib/projects/guard', () => ({ resolveShareToken: async () => shared }));
vi.mock('$lib/server/access', () => ({ isOwnerEmail: (e?: string | null) => e === 'owner@example.com' }));

const { GET } = await import('./[slug]/[...path]/+server');
const { PROJECT_CARDS } = await import('$lib/projects/cards');
const { projectElsewhere } = await import('$lib/projects/elsewhere');

const open = (search = ''): Promise<Response> =>
  (GET as any)({
    params: { slug: 'policy-red-team', path: '' },
    url: new URL(`https://strangeramblings.com/projects/policy-red-team${search}`),
    locals: { auth: async () => (email ? { user: { email } } : null) },
    cookies: {},
    request: new Request('https://strangeramblings.com/projects/policy-red-team'),
  });

describe('/projects/policy-red-team', () => {
  beforeEach(() => {
    visRows = [];
    email = null;
    shared = false;
  });

  it('is not found for a visitor while it is private', async () => {
    const res = await open();
    expect(res.status).toBe(404);
    expect(res.headers.get('location')).toBeNull();
  });

  it('sends the owner on, uncached', async () => {
    email = 'owner@example.com';
    const res = await open();
    expect(res.status).toBe(307);
    expect(res.headers.get('location')).toBe('https://policy-lab.strangeramblings.com/refinement');
    expect(res.headers.get('cache-control')).toBe('private, no-store');
  });

  it('sends a share link on without its token', async () => {
    shared = true;
    const res = await open('?t=secret');
    expect(res.status).toBe(307);
    expect(res.headers.get('location')).not.toContain('secret');
  });

  it('opens to everyone once it is public', async () => {
    visRows = [{ projectKey: 'policy-red-team', isPublic: true }];
    expect((await open()).status).toBe(307);
  });
});

describe('projects on a host of their own', () => {
  it('load the page afresh from their card, so the redirect is followed', () => {
    const cards = PROJECT_CARDS.filter((c) => projectElsewhere(c.key));
    expect(cards.map((c) => c.key)).toEqual(['policy-red-team']);
    for (const c of cards) expect(c.separateApp).toBe(true);
  });

  it('knows nothing of an ordinary project or an inherited name', () => {
    expect(projectElsewhere('hex')).toBeNull();
    expect(projectElsewhere('toString')).toBeNull();
  });
});
