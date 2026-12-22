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
let saved: unknown = null;
vi.mock('$lib/server/models/settings', () => ({
  getSetting: async (key: string) => {
    if (saved instanceof Error) throw saved;
    return key === 'projects.view' ? saved : null;
  },
}));
vi.mock('$lib/server/access', () => ({ isOwnerEmail: (e?: string | null) => e === 'owner@example.com' }));

const { load } = await import('./+page.server');
const { PROJECT_CARDS } = await import('$lib/projects/cards');

let headers: Record<string, string> = {};
let dropped: string[] = [];
const run = (opts: { query?: string; cookie?: string } = {}) => {
  const url = new URL(`https://strangeramblings.com/projects${opts.query ? `?view=${opts.query}` : ''}`);
  return (load as any)({
    url,
    cookies: { get: (name: string) => (name === 'sr_projects_view' ? opts.cookie : undefined), delete: (name: string) => dropped.push(name) },
    setHeaders: (h: Record<string, string>) => Object.assign(headers, h),
    locals: { auth: async () => (email ? { user: { email } } : null) },
  });
};

describe('/projects index load', () => {
  beforeEach(() => {
    email = null;
    visRows = [];
    headers = {};
    saved = null;
    dropped = [];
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

  it('draws the view the owner set, for everyone, and the posters until he sets one', async () => {
    expect((await run()).view).toBe('posters');
    saved = { view: 'place' };
    expect((await run()).view).toBe('place');
    saved = { view: 'nonsense' };
    expect((await run()).view).toBe('posters');
    saved = new Error('no database');
    expect((await run()).view).toBe('posters');
  });

  it('shows another view by link to the owner alone', async () => {
    expect((await run({ query: 'notes' })).view).toBe('posters');
    email = 'owner@example.com';
    expect((await run({ query: 'notes' })).view).toBe('notes');
  });

  it("ignores the old switch's cookie, and deletes it", async () => {
    expect((await run({ cookie: 'place' })).view).toBe('posters');
    expect(dropped).toEqual(['sr_projects_view']);
    dropped = [];
    await run();
    expect(dropped).toEqual([]);
  });

  it('keeps the page out of shared caches, because it differs by viewer', async () => {
    await run();
    expect(headers['cache-control']).toBe('private, no-cache');
  });
});
