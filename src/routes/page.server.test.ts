import { beforeEach, describe, expect, it, vi } from 'vitest';

// The front page's load, with every reader faked: the tagline, who is sent the
// desk, what a visitor's data may hold, and that nothing which fails or hangs
// takes the page down. The tagline store's own fallbacks are tested in
// $lib/server/landing-tagline.test.ts.

vi.mock('$app/environment', () => ({ dev: false, browser: false, building: false }));
vi.mock('virtual:sr-source-footprint', () => ({ SOURCE_FOOTPRINT: { categories: { tests: { lines: 9 } } } }));
const stepsToday = vi.fn();
vi.mock('$lib/landing/steps-today.server', () => ({ stepsToday }));
const ramblerDay = vi.fn();
vi.mock('$lib/landing/ramblers/day.server', () => ({ ramblerDay }));
const getReleaseShowcase = vi.fn();
vi.mock('$lib/releases/public', () => ({ getReleaseShowcase }));
const loadShowcase = vi.fn();
vi.mock('$lib/landing/showcase.server', () => ({ loadShowcase }));
const loadNow = vi.fn();
vi.mock('$lib/now/now.server', () => ({ loadNow }));
const getAllPosts = vi.fn();
vi.mock('$lib/blog', () => ({ getAllPosts }));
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

let vitals: () => Promise<Response>;
function event() {
  const headers: Record<string, string> = {};
  return {
    fetch: () => vitals(),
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
  // Every source is down unless a test says otherwise.
  for (const read of [loadNow, loadShowcase, getReleaseShowcase, stepsToday, ramblerDay, getAllPosts]) read.mockReset().mockRejectedValue(new Error('no database'));
  vitals = async () => new Response('', { status: 503 });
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

describe('landing load: what is sent', () => {
  beforeEach(() => {
    getSetting.mockResolvedValue(null);
    owner.mockReset().mockResolvedValue(false);
  });
  const PRINTED = ['day', 'daydream', 'figures', 'health', 'posts', 'releases', 'steps', 'tagline', 'testLines', 'valley', 'vitals', 'vitalsNow'];

  it('is a page of dashes, and not an error, when every source is down', async () => {
    const { data } = await run();
    expect(data).toMatchObject({ figures: { site: { here: null, day: null }, machines: null, news: null, built: null }, vitalsNow: null, steps: null, health: null, daydream: null, valley: null, releases: null, posts: [] });
  });

  it('is what the page prints, and no more of the sources than that', async () => {
    loadShowcase.mockResolvedValue({
      daydream: { week: { questions: 7, areas: 'SECRET' }, impact: { hitRate: 0.2, rated: 5, shipped: 'SECRET' }, rules: { cadenceMinutes: 45, windowDays: 28, loopStart: 'SECRET' } },
      health: { kmYear: 10, stepsYear: 20, bestDay: 'SECRET', bands: { sleep: 'SECRET' } },
      app: { tabs: 'SECRET' },
      wildmind: { state: 'live', day: 3, generation: 2, invented: 1, placesFound: 4, map: 'SECRET', people: [{ name: 'SECRET' }] },
    });
    vitals = async () => Response.json({ town: 'Sampleton', recovery: 'SECRET', strain: 'SECRET', weather: null, sun: null, dayPhase: 'day', pulse: 60, sources: { weather: false, recovery: 'SECRET' } });
    getAllPosts.mockResolvedValue([1, 2, 3].map((n) => ({ slug: `p${n}`, title: `Post ${n}`, publishedAt: null, contentMd: 'SECRET' })));
    const { data } = await run();
    expect(Object.keys(data).sort()).toEqual(PRINTED);
    expect(JSON.stringify(data)).not.toContain('SECRET');
    expect(data).toMatchObject({ valley: { day: 3, generation: 2, invented: 1, places: 4 }, posts: [{ slug: 'p1' }, { slug: 'p2' }], vitals: null, vitalsNow: { town: 'Sampleton', pulse: 0 } });
  });

  it('says nothing about the valley while its box is not answering', async () => {
    loadShowcase.mockResolvedValue({ daydream: { week: null, impact: null, rules: {} }, health: {}, wildmind: { state: 'offline', day: 3 } });
    expect((await run()).data).toMatchObject({ valley: null });
  });

  it('is not held up by a source that hangs, or by the weather', async () => {
    loadNow.mockReturnValue(new Promise(() => {}));
    let answer!: (r: Response) => void;
    vitals = () => new Promise((done) => (answer = done));
    const t0 = Date.now();
    const data = (await run()).data as unknown as { figures: { machines: unknown }; vitalsNow: unknown; vitals: Promise<unknown> };
    expect(Date.now() - t0).toBeLessThan(3000);
    expect(data.figures.machines).toBeNull();
    // Still on its way: the page streams it in.
    expect(data.vitalsNow).toBeUndefined();
    answer(new Response('', { status: 503 }));
    expect(await data.vitals).toBeNull();
  });
});
