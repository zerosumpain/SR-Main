import { describe, it, expect, vi, beforeEach } from 'vitest';

// The public is sent an empty visibility map, so the hand-built cards MUST be
// filtered on the server. On 2026-10-02 they were filtered in the browser
// against that empty map, every static key fell back to its public default,
// and anonymous visitors saw every card the owner had toggled private.

let visRows: { projectKey: string; isPublic: boolean }[] = [];
let email: string | null = null;

vi.mock('$lib/db', () => {
  // First select() is the builds query (…where().orderBy()), second is the
  // visibility table (…from()). Both are awaited directly.
  let call = 0;
  return {
    db: {
      select: () => {
        const isBuilds = call++ % 2 === 0;
        const chain: any = {
          from: () => chain,
          where: () => chain,
          orderBy: () => chain,
          then: (res: (v: unknown) => unknown) => res(isBuilds ? [] : visRows),
        };
        return chain;
      },
    },
  };
});
vi.mock('$lib/server/access', () => ({ isOwnerEmail: (e?: string | null) => e === 'owner@example.com' }));

const { load } = await import('./+page.server');
const { PROJECT_CARDS } = await import('$lib/projects/cards');

let headers: Record<string, string> = {};
const run = (opts: { query?: string; cookie?: string } = {}) => {
  const url = new URL(`https://strangeramblings.com/projects${opts.query ? `?view=${opts.query}` : ''}`);
  return (load as any)({
    url,
    cookies: { get: (name: string) => (name === 'sr_projects_view' ? opts.cookie : undefined) },
    setHeaders: (h: Record<string, string>) => Object.assign(headers, h),
    locals: { auth: async () => (email ? { user: { email } } : null) },
  });
};

describe('/projects index load', () => {
  beforeEach(() => {
    email = null;
    visRows = [];
    headers = {};
  });

  // A private card goes to the public LOCKED: the card shows, opening it does not.
  const lockedKeys = (data: { cards: { key: string; locked?: true }[] }) => data.cards.filter((c) => c.locked).map((c) => c.key);

  it('locks a card toggled private for the public', async () => {
    visRows = [{ projectKey: 'policy-engine', isPublic: false }];
    const data = await run();
    expect(lockedKeys(data)).toContain('policy-engine');
    expect(lockedKeys(data)).not.toContain('engine-room');
    expect(data.visibility).toEqual({});
  });

  it('locks a private-by-default card for the public', async () => {
    const data = await run();
    expect(lockedKeys(data)).toContain('field-study-8');
  });

  it('never locks anything for the owner, and never sends the public an owner-only card', async () => {
    visRows = [{ projectKey: 'policy-engine', isPublic: false }];
    expect((await run()).ownerCards).toEqual([]);
    email = 'owner@example.com';
    expect(lockedKeys(await run())).toEqual([]);
  });

  it('gives the owner every card', async () => {
    email = 'owner@example.com';
    visRows = [{ projectKey: 'policy-engine', isPublic: false }];
    const data = await run();
    expect(data.cards).toHaveLength(PROJECT_CARDS.length);
  });

  it("reads the visitor's view choice: a ?view= link, then the cookie, then the posters", async () => {
    expect((await run()).view).toMatchObject({ view: 'posters', source: 'auto' });
    expect((await run({ cookie: 'place' })).view).toMatchObject({ view: 'place', source: 'cookie' });
    expect((await run({ cookie: 'place', query: 'sentence' })).view).toMatchObject({ view: 'sentence', source: 'query' });
    expect((await run({ cookie: 'nonsense' })).view).toMatchObject({ view: 'posters', source: 'auto' });
  });

  it('keeps the page out of shared caches, because it differs by cookie and viewer', async () => {
    await run();
    expect(headers['cache-control']).toBe('private, no-cache');
  });
});
