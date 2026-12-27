import { beforeEach, describe, expect, it, vi } from 'vitest';

const m = vi.hoisted(() => ({
  on: true as boolean,
  state: { at: null, slot: null, tried: null, last: null, again: [], busyUntil: null } as Record<string, unknown>,
  made: 0,
  review: vi.fn(),
  save: vi.fn(),
  allowed: true,
}));

vi.mock('$lib/server/models/settings', () => ({ getSetting: async () => m.on }));
vi.mock('$lib/daydream/budget', () => ({ quotaGuard: () => ({ check: async () => ({ allowed: m.allowed, reason: 'spent' }), begin: async () => {}, end: async () => ({ weeklyPct: 1 }) }) }));
vi.mock('$lib/daydream/model', () => ({ resolveDaydreamModel: async () => ({ provider: 'codex', modelId: 'a-model' }) }));
vi.mock('$lib/daydream/news/news.server', () => ({ loadNewsState: async () => m.state, saveNewsState: m.save, dropUnchecked: async () => {}, newsMadeToday: async () => m.made, reviewNews: m.review }));
vi.mock('$lib/daydream/thought-store', () => ({ mutedKinds: async () => new Set() }));
vi.mock('$lib/news/correlate.server', () => ({ loadAnchors: async () => ({ anchors: [] }) }));
vi.mock('$lib/news/reader', () => ({ readNewsStory: vi.fn() }));
vi.mock('$lib/news/sources', () => ({ getNewsFeed: async () => ({ stories: [] }) }));
vi.mock('$lib/news/store', () => ({ recordStories: async () => {} }));

import { daydreamNews } from './daydream-news';

const run = (at: string) => daydreamNews.run({ now: Date.parse(at), config: {}, action: {} as never });
const saved = () => m.save.mock.calls.at(-1)![0];
const review = { at: '2026-12-27T07:31:00.000Z', read: 41, shared: 1, passed: [] };

beforeEach(() => {
  Object.assign(m, { on: true, state: { at: null, slot: null, tried: null, last: null, again: [], busyUntil: null }, made: 0, allowed: true });
  m.review.mockReset().mockResolvedValue({ done: true, review, tokens: { prompt: 1, completion: 1 }, again: [] });
  m.save.mockReset();
});

describe('daydream-news', () => {
  it('reads once for each part of the day, and records it', async () => {
    const out = await run('2026-12-27T07:31:00Z');
    expect([out.outcome, out.summary]).toEqual(['ok', 'Read 41 stories at 07:31, shared 1']);
    expect(out.details).toMatchObject({ quota: { weeklyPct: 1 } });
    expect(saved()).toMatchObject({ slot: '2026-12-27:morning', last: review, busyUntil: null });
    m.state = { ...m.state, slot: '2026-12-27:morning' };
    expect((await run('2026-12-27T08:00:00Z')).outcome).toBe('skipped');
  });

  it('does nothing when daydreaming is off, the day is full or the allowance is spent', async () => {
    m.on = false;
    expect((await run('2026-12-27T07:31:00Z')).outcome).toBe('skipped');
    Object.assign(m, { on: true, made: 2 });
    expect((await run('2026-12-27T07:31:00Z')).outcome).toBe('skipped');
    Object.assign(m, { made: 0, allowed: false });
    expect((await run('2026-12-27T07:31:00Z')).summary).toBe('budget: spent');
    expect(m.review).not.toHaveBeenCalled();
  });

  it('keeps the stories after a failure, and lets the part of the day go after three', async () => {
    m.review.mockRejectedValue(new Error('gateway down'));
    await run('2026-12-27T07:31:00Z');
    expect(saved()).toMatchObject({ at: null, slot: null, tried: { n: 1 } });
    m.state = { ...m.state, tried: { slot: '2026-12-27:morning', n: 2 } };
    await run('2026-12-27T08:01:00Z');
    expect(saved()).toMatchObject({ at: null, slot: '2026-12-27:morning' });
  });

  it('counts a go before the work, and never reads twice at once', async () => {
    await run('2026-12-27T07:31:00Z');
    expect(m.save.mock.calls[0][0]).toMatchObject({ tried: { n: 1 }, busyUntil: '2026-12-27T07:46:00.000Z' });
    m.review.mockClear();
    m.state = { ...m.state, busyUntil: '2026-12-27T07:46:00.000Z' };
    expect((await run('2026-12-27T07:35:00Z')).summary).toBe('already reading the news');
    expect(m.review).not.toHaveBeenCalled();
    expect((await run('2026-12-27T07:47:00Z')).outcome).toBe('ok');
  });

  it('goes back to a story lost to a passing failure, three times at most', async () => {
    m.review.mockResolvedValue({ done: true, review, tokens: { prompt: 1, completion: 1 }, again: ['hn:1', 'hn:2'] });
    m.state = { ...m.state, again: [{ key: 'hn:1', n: 2 }] };
    await run('2026-12-27T07:31:00Z');
    expect(m.review.mock.calls[0][0].again).toEqual(['hn:1']);
    expect(saved().again).toEqual([{ key: 'hn:2', n: 1 }]);
  });
});
