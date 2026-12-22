import { beforeEach, describe, expect, it, vi } from 'vitest';

// A member holding jkai · daydreams reaches this page. Everything on it but the
// figures carries note titles, so for a member those reads are never made.
const h = vi.hoisted(() => ({ owner: true, loadOutcomes: vi.fn(), loadAutonomy: vi.fn(), loadImpact: vi.fn() }));
vi.mock('$lib/server/owner', () => ({ isOwnerRequest: async () => h.owner }));
vi.mock('$lib/daydream/outcomes.server', () => ({ loadOutcomes: h.loadOutcomes }));
vi.mock('$lib/daydream/impact.server', () => ({ loadImpact: h.loadImpact }));
vi.mock('$lib/daydream/act/autonomy.server', () => ({ loadAutonomy: h.loadAutonomy }));
const { load } = await import('./+page.server');
const { load: solutions } = await import('../solutions/+page.server');

const SECRET = 'A private note title';
const impact = { windowDays: 28 };
const run = async () => (await load({} as Parameters<typeof load>[0])) as Record<string, unknown>;

beforeEach(() => {
  h.owner = true;
  h.loadImpact.mockReset().mockResolvedValue({ impact, results: [{ kind: 'check', title: SECRET, at: '', href: '' }] });
  h.loadOutcomes.mockReset().mockResolvedValue({ impact, list: [{ key: 'k', at: new Date().toISOString(), state: 'done', start: false, note: { id: 'n', title: SECRET } }], trackers: [] });
  h.loadAutonomy.mockReset().mockRejectedValue(new Error('no settings'));
  vi.spyOn(console, 'error').mockImplementation(() => {});
});

describe('what came of it', () => {
  it('gives a member the figures and nothing with a title in it', async () => {
    h.owner = false;
    const data = await run();
    expect(data).toEqual({ member: true, impact, owner: null, loadError: null });
    expect(JSON.stringify(data)).not.toContain(SECRET);
    expect(h.loadOutcomes).not.toHaveBeenCalled();
    expect(h.loadAutonomy).not.toHaveBeenCalled();
  });

  it('gives the owner the list, even when the ladder cannot be read', async () => {
    expect(await run()).toMatchObject({ member: false, loadError: null, owner: { led: 1, list: [{ key: 'k' }] } });
  });

  it('says a database error in plain words, never the query', async () => {
    h.loadOutcomes.mockRejectedValue(new Error('Failed query: select "title" from "daydream_thoughts" params: someone@example.test'));
    expect((await run()).loadError).toBe('One of the reads behind this page failed.');
  });

  it('takes over from Solutions', () => {
    expect(() => solutions({} as Parameters<typeof solutions>[0])).toThrow(expect.objectContaining({ status: 308, location: '/jkai/daydreams/impact' }));
  });
});
