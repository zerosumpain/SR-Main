import { beforeEach, describe, expect, it, vi } from 'vitest';

// The landing page's load, with every reader faked: this checks only that the
// masthead's tagline reaches the page (the owner's line, or the default when
// the store has none or cannot be read). The store's own fallbacks are tested
// in $lib/server/landing-tagline.test.ts.

vi.mock('$app/environment', () => ({ dev: false, browser: false, building: false }));
vi.mock('$lib/landing/steps-today.server', () => ({ stepsToday: async () => null }));
vi.mock('$lib/landing/ramblers/day.server', () => ({ ramblerDay: async () => ({}) }));
vi.mock('$lib/releases/public', () => ({ getReleaseShowcase: async () => null }));
vi.mock('$lib/landing/capabilities.server', () => ({ loadCapabilityFacts: async () => ({}) }));
vi.mock('$lib/landing/showcase.server', () => ({ loadShowcase: async () => ({}) }));
vi.mock('$lib/landing/sun.server', () => ({ ownerSun: async () => null }));
const loadNow = vi.fn();
vi.mock('$lib/now/now.server', () => ({ loadNow }));
vi.mock('$lib/blog', () => ({ getAllPosts: async () => [] }));
const owner = vi.fn(async () => false);
vi.mock('$lib/server/owner', () => ({ isOwnerRequest: owner }));
const loadDesk = vi.fn();
vi.mock('$lib/today/desk.server', () => ({ loadDesk }));
vi.mock('$lib/projects/owner-cards.server', () => ({ OWNER_ONLY_CARDS: [] }));
vi.mock('$lib/connectors/summary', () => ({ syncAttentionSummary: async () => null }));
vi.mock('$lib/github/open-prs', () => ({ mergeablePrSummary: async () => null }));

const getSetting = vi.fn();
vi.mock('$lib/server/models/settings', () => ({ getSetting, setSetting: vi.fn(), deleteSetting: vi.fn() }));

const { DEFAULT_LANDING_TAGLINE } = await import('$lib/constants/landing-tagline');
// Imported fresh per test: the tagline store remembers its last good line.
let load: typeof import('./+page.server').load;

function event() {
  const headers: Record<string, string> = {};
  return {
    fetch: async () => new Response('{}'),
    locals: {},
    getClientAddress: () => '203.0.113.9',
    cookies: { get: () => undefined },
    url: new URL('https://strangeramblings.com/'),
    setHeaders: (h: Record<string, string>) => Object.assign(headers, h),
    headers,
  };
}

async function run() {
  const e = event();
  const data = (await load(e as unknown as Parameters<typeof load>[0])) as { tagline: string };
  return { data, headers: e.headers };
}

beforeEach(async () => {
  loadNow.mockReset().mockRejectedValue(new Error('no database'));
  getSetting.mockReset();
  vi.resetModules();
  ({ load } = await import('./+page.server'));
});

describe('landing load: tagline', () => {
  it('passes the owner’s saved tagline', async () => {
    getSetting.mockImplementation(async (key: string) => (key === 'landing.tagline' ? { text: 'A new line.' } : null));
    expect((await run()).data.tagline).toBe('A new line.');
  });

  it('passes the default when none is saved', async () => {
    getSetting.mockResolvedValue(null);
    expect((await run()).data.tagline).toBe(DEFAULT_LANDING_TAGLINE);
  });

  it('passes the default, and still renders, when the database read fails', async () => {
    getSetting.mockRejectedValue(new Error('no database'));
    expect((await run()).data.tagline).toBe(DEFAULT_LANDING_TAGLINE);
  });

  // Not new with the tagline, but the tagline depends on it: a shared cache
  // would keep serving the old line after a save.
  it('stays out of shared caches, so a saved tagline shows on the next load', async () => {
    getSetting.mockResolvedValue(null);
    expect((await run()).headers['cache-control']).toBe('private, no-cache');
  });
});

// His notes and his workflows' errors are in the desk, so the gate is that a
// visitor's data has no such key at all, not that the page declines to draw it.
describe('landing load: the owner’s desk', () => {
  beforeEach(() => {
    getSetting.mockResolvedValue(null);
    loadDesk.mockReset().mockResolvedValue({ title: 'One thing needs you.' });
    owner.mockReset().mockResolvedValue(false);
  });

  it('is absent from a visitor’s page, and never read for one', async () => {
    const { data } = await run();
    expect(data).not.toHaveProperty('desk');
    expect(JSON.stringify(data)).not.toContain('needs you');
    expect(loadDesk).not.toHaveBeenCalled();
  });

  it('is absent when the owner check itself fails', async () => {
    owner.mockRejectedValue(new Error('no session store'));
    expect((await run()).data).not.toHaveProperty('desk');
    expect(loadDesk).not.toHaveBeenCalled();
  });

  // Back after signing out would otherwise redraw his notes from the browser's store.
  it('is not kept by the browser, while a visitor keeps quick Back', async () => {
    expect((await run()).headers['cache-control']).toBe('private, no-cache');
    owner.mockRejectedValue(new Error('no session store'));
    expect((await run()).headers['cache-control']).toBe('private, no-cache');
    owner.mockReset().mockResolvedValue(true);
    expect((await run()).headers['cache-control']).toBe('private, no-store');
  });

  it('is on the owner’s page, and a failed read is not an error page', async () => {
    owner.mockResolvedValue(true);
    expect((await run()).data).toMatchObject({ desk: { first: { title: 'One thing needs you.' }, folded: false } });
    vi.spyOn(console, 'error').mockImplementation(() => {});
    loadDesk.mockRejectedValue(new Error('no database'));
    const { desk } = (await run()).data as unknown as { desk: { first: unknown; late: Promise<unknown> } };
    expect(desk.first).toBeNull();
    expect(await desk.late).toBeNull();
  });
});

describe('landing load: the live strip', () => {
  const NOW = {
    at: '',
    site: { here: 2, day: { views: 90, visitors: 30 }, month: null, daily: [{ date: '2026-12-20', count: 9 }], top: [{ label: 'Hex', href: '/projects/hex', views: 4 }] },
    machines: { callsYesterday: 700, runsWeek: 41, jkaiSteps: 12 },
    news: { total: 5000, readMonth: 33, talked: [] },
    built: null,
  };
  beforeEach(() => {
    getSetting.mockResolvedValue(null);
    owner.mockReset().mockResolvedValue(false);
  });

  it('sends five numbers, not the whole of /now', async () => {
    loadNow.mockResolvedValue(NOW);
    expect((await run()).data).toMatchObject({ nowStrip: { here: 2, views: 90, calls: 700, runs: 41, stories: 5000 } });
    expect(Object.keys(((await run()).data as unknown as { nowStrip: object }).nowStrip)).toHaveLength(5);
  });

  it('never holds the page for them', async () => {
    loadNow.mockReturnValue(new Promise(() => {}));
    const t0 = Date.now();
    expect((await run()).data).toMatchObject({ nowStrip: null });
    expect(Date.now() - t0).toBeLessThan(1500);
  });
});
