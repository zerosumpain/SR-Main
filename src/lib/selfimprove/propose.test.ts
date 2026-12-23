import { describe, it, expect, vi, beforeEach } from 'vitest';
import type { BacklogItemData } from './types';

const h = vi.hoisted(() => ({
  backlog: [] as BacklogItemData[],
  attempts: [] as Array<{ slug: string; status: string; error?: string }>,
  watches: [] as Array<{ description: string }>,
}));

vi.mock('./backlog', () => ({
  listBacklog: vi.fn(async () => h.backlog),
  pickWork: vi.fn((items: BacklogItemData[], kind: string | string[], limit: number) => {
    const kinds = typeof kind === 'string' ? [kind] : kind;
    return items.filter((i) => kinds.includes(i.kind) && i.status === 'open' && !i.buildRef).slice(0, limit);
  }),
  // The real rule (tested in backlog.test.ts): an accepted brief is the tap.
  isOwnerAccepted: vi.fn((i: BacklogItemData) => Boolean(i.grooming?.acceptedAt)),
  markAttempt: vi.fn(async (item: BacklogItemData, o: { status: string; error?: string }) => {
    h.attempts.push({ slug: item.slug, status: o.status, error: o.error });
  }),
}));

import { proposeFeatures } from './propose';

function item(over: Partial<BacklogItemData>): BacklogItemData {
  return {
    slug: 'x',
    title: 'X',
    detail: 'because of a thing',
    kind: 'feature',
    status: 'open',
    priority: 2,
    attempts: 0,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    ...over,
  };
}

const lanes = {
  startDelivery: vi.fn(async () => ({ ref: 'delivery:x', label: 'x' })),
  createWatch: vi.fn(async (input: { description: string }) => {
    h.watches.push(input);
    return { ref: 'monitor:w1', label: 'watch “rail” on 0 */6 * * *' };
  }),
};

beforeEach(() => {
  h.backlog = [];
  h.attempts = [];
  h.watches = [];
  vi.clearAllMocks();
});

/** An accepted brief — the owner's tap since D3. */
const tap: Pick<BacklogItemData, 'grooming'> = {
  grooming: {
    problem: 'It is missing.',
    outcome: 'It exists.',
    acceptanceCriteria: ['It works'],
    constraints: [],
    nonGoals: [],
    dependencies: [],
    implementationNotes: [],
    validation: [],
    assumptions: [],
    openQuestions: [],
    decisions: [],
    relatedItems: [],
    effort: 'small',
    risk: 'low',
    readiness: { score: 90, status: 'ready', reason: 'Clear.' },
    assistantSummary: '',
    modelId: 'test-model',
    groomedAt: '2026-09-26T08:59:00.000Z',
    acceptedAt: '2026-09-26T09:00:00.000Z',
    revision: 1,
  },
};

describe('accepted builds', () => {
  it('wait for Claude Code: they are counted, and nothing is started or changed', async () => {
    h.backlog = [
      item({ slug: 'a', ...tap }),
      item({ slug: 'b', kind: 'tool', ...tap }),
      // The site's own builder tried this one and its preview failed.
      item({ slug: 'c', buildRef: 'delivery:old', ...tap }),
      item({ slug: 'd' }),
      item({ slug: 'e', commissionId: 'c1', ...tap }),
    ];
    const actions = await proposeFeatures('run1', { lanes });
    expect(actions).toEqual([{ kind: 'proposal', detail: '3 accepted idea(s) waiting for Claude Code' }]);
    expect(lanes.startDelivery).not.toHaveBeenCalled();
    expect(h.attempts).toEqual([]);
  });
});

describe('watches', () => {
  it('creates a monitor for a tapped watch', async () => {
    h.backlog = [item({ slug: 'w', kind: 'watch', title: 'Watch the tide', ...tap })];

    const actions = await proposeFeatures('run1', { lanes });

    expect(h.watches[0].description).toContain('Watch the tide');
    expect(actions.map((a) => a.kind)).toContain('watch_created');
    expect(h.attempts).toEqual([{ slug: 'w', status: 'shipped', error: undefined }]);
  });

  it('holds an untapped watch — it fires on a schedule and can notify', async () => {
    h.backlog = [item({ slug: 'w', kind: 'watch' })];

    const actions = await proposeFeatures('run1', { lanes });

    expect(h.watches).toHaveLength(0);
    expect(actions[0].detail).toContain('waiting for a tap');
  });

  it('says so when the host has no watch lane at all', async () => {
    h.backlog = [item({ slug: 'w', kind: 'watch', ...tap })];

    const actions = await proposeFeatures('run1', { lanes: {} });

    expect(actions[0].detail).toContain('no watch lane');
  });
});
