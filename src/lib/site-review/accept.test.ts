import { beforeEach, describe, expect, it, vi } from 'vitest';

const h = vi.hoisted(() => ({ item: null as Record<string, unknown> | null, update: vi.fn(), handoff: vi.fn() }));
vi.mock('$lib/selfimprove/backlog', async (orig) => ({
  ...(await orig<object>()),
  getBacklogItem: async () => h.item,
  listBacklog: async () => [],
  updateBacklogItem: h.update,
  setHandoff: h.handoff,
}));

import { acceptIdea } from './queue.server';

const idea = { slug: 'a', title: 'Say when the last train is', detail: 'He looks it up by hand.', kind: 'feature', priority: 3, status: 'open', attempts: 0, createdAt: '2026-12-01T00:00:00Z', updatedAt: '2026-12-01T00:00:00Z' };

beforeEach(() => {
  h.item = { ...idea };
  h.update.mockReset().mockImplementation(async (_s, input) => ({ ...idea, ...input }));
  h.handoff.mockReset();
});

describe('a yes to an idea on the backlog', () => {
  it('uses its own words when no brief was written, and names a repository', async () => {
    expect(await acceptIdea('a')).toMatchObject({ ok: true, ahead: 0, repo: expect.stringMatching(/^SR-/) });
    expect(h.update.mock.calls[0][1].grooming).toEqual({ problem: idea.detail, outcome: idea.title, acceptanceCriteria: [] });
    expect(h.handoff.mock.calls[0][1]).toMatchObject({ state: 'queued' });
  });
  it('keeps a brief that was written', async () => {
    const grooming = { problem: 'p', outcome: 'o', acceptanceCriteria: ['c'] };
    h.item = { ...idea, grooming };
    await acceptIdea('a');
    expect(h.update.mock.calls[0][1].grooming).toEqual(grooming);
  });
  it('never sends a watch to Claude Code', async () => {
    h.item = { ...idea, kind: 'watch' };
    expect(await acceptIdea('a')).toMatchObject({ ok: true, repo: null });
    expect(h.handoff).not.toHaveBeenCalled();
  });
  it('refuses what is not waiting', async () => {
    for (const over of [{ status: 'shipped' }, { status: 'abandoned' }, { removedAt: 'x' }, { commissionId: 'c' }]) {
      h.item = { ...idea, ...over };
      expect((await acceptIdea('a')).ok).toBe(false);
    }
    h.item = null;
    expect((await acceptIdea('a')).ok).toBe(false);
    expect(h.update).not.toHaveBeenCalled();
  });
});
