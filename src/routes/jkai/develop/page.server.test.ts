import { beforeEach, describe, expect, it, vi } from 'vitest';

// A member holding jkai · develop reads this page. He sees that a build exists
// and how far it has got; its brief, its questions and every daydream line are
// the owner's.
const SECRET = 'A private sentence';
const h = vi.hoisted(() => ({ owner: true, builds: [] as unknown[], rows: [] as unknown[][], loadOutcomes: vi.fn(), listBacklog: vi.fn() }));
vi.mock('$lib/db', () => ({
  db: { select: () => ({ from: () => ({ groupBy: async () => h.rows[0], orderBy: async () => h.rows[1] }) }) },
}));
vi.mock('$lib/jkai/queries', () => ({ getBuildList: async () => h.builds }));
vi.mock('$lib/server/owner', () => ({ isOwnerRequest: async () => h.owner }));
vi.mock('$lib/daydream/outcomes.server', () => ({ loadOutcomes: h.loadOutcomes }));
vi.mock('$lib/selfimprove/backlog', () => ({ listBacklog: h.listBacklog }));
const { load } = await import('./+page.server');

const depends = vi.fn();
const run = async () => (await load({ depends } as unknown as Parameters<typeof load>[0])) as Record<string, any>;
const build = (id: string, over = {}) => ({
  id, title: `Build ${id}`, prompt: SECRET, status: 'paused', outcome: null, planStatus: null, origin: null, gitTargetConfig: null,
  publishedSlug: null, projectSlug: null, serveConfig: null, cardTitle: null, cardBlurb: null, cardTag: null, tokensUsed: 1, createdAt: new Date(0), ...over,
});
const state = {
  version: 1, area: 'Health', stage: 'review', originalAsk: SECRET,
  brief: { revision: 1, outcome: SECRET, constraints: SECRET, routes: ['/health'], acceptedAt: '2026-01-01' },
  criteria: [{ id: 'c1', text: SECRET, verdict: 'unverified', evidence: SECRET, revision: null }],
  decisions: [{ id: 'd1', question: SECRET, answer: null, at: '2026-01-01' }],
  session: { engine: 'pi', id: null, file: null, recovery: null }, candidate: null, gate: null,
  preview: { url: null, status: 'unavailable', detail: SECRET }, batch: null, acceptedAt: null, releasePolicy: 'preview_only',
};
const shipped = (slug: string, over = {}) => ({
  key: slug, at: '2026-01-01', kind: 'Build shipped', what: SECRET, result: null, state: 'done', start: false,
  href: `/jkai/develop/backlog?item=${slug}`, note: { id: 'n', title: SECRET }, ...over,
});

beforeEach(() => {
  h.owner = true;
  h.builds = [build('a', { gitTargetConfig: { backlogSlug: 'heating' } }), build('b')];
  h.rows = [[{ buildId: 'b', n: 3 }], [{ buildId: 'a', state, updatedAt: new Date(0) }]];
  h.loadOutcomes.mockReset().mockResolvedValue({ list: [shipped('heating'), shipped('other'), shipped('gone', { state: 'undone' }), shipped('idea', { kind: 'On the build list', start: true })] });
  h.listBacklog.mockReset().mockResolvedValue([{ slug: 'heating', status: 'shipped' }, { slug: 'idea', status: 'open' }]);
  vi.spyOn(console, 'error').mockImplementation(() => {});
});

describe('develop', () => {
  it('splits features from the archive, with real round counts', async () => {
    const data = await run();
    expect(depends).toHaveBeenCalledWith('jkai:develop');
    expect(data.features).toMatchObject([{ buildId: 'a', group: 'waiting', detail: SECRET }]);
    expect(data.archive).toMatchObject([{ id: 'b', iterationCount: 3 }]);
  });

  it('gives a member rows with none of the words in them, and never reads the notes', async () => {
    h.owner = false;
    const data = await run();
    expect(data).toMatchObject({ member: true, daydream: null, features: [{ buildId: 'a' }], archive: [{ id: 'b' }] });
    expect(JSON.stringify(data)).not.toContain(SECRET);
    expect(h.loadOutcomes).not.toHaveBeenCalled();
    expect(h.listBacklog).not.toHaveBeenCalled();
  });

  it('opens a shipped idea at the build that made it, and counts what is still open', async () => {
    const daydream = await (await run()).daydream;
    expect(daydream.built.map((o: { href: string }) => o.href)).toEqual(['/jkai/develop/a', '/jkai/develop/backlog?item=other']);
    expect(daydream.open).toBe(1);
  });

  it('still opens when the notes cannot be read', async () => {
    h.loadOutcomes.mockRejectedValue(new Error('no'));
    const data = await run();
    expect(data.features).toHaveLength(1);
    expect(await data.daydream).toBeNull();
  });
});
