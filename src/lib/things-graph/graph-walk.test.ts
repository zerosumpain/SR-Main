import { describe, expect, it } from 'vitest';
import { GraphWalk, PICKS_MAX, WORDS_ID, wordsLeft, type Asker } from './graph-walk.svelte';
import type { About, Tie } from '$lib/nav/things';

const tie = (id: string): Tie => (id.startsWith('trip:') ? { id, label: 'Whitby', group: 'thing', kind: 'trip', how: 'both have a0' } : { id, label: `Name ${id}`, group: 'person', how: '2 emails' });
const world: Record<string, string[]> = { me: Array.from({ length: 10 }, (_, i) => `a${i}`), a0: ['b0', 'me', 'trip:1'], a1: ['b1'], b0: [], 'trip:1': ['b1'] };
const ask: Asker = async (id) => {
  if (id === 'gone') return { ok: false, status: 404 };
  const ties = (world[id] ?? []).map(tie);
  const about: About = id.startsWith('trip:')
    ? { name: null, thing: { ref: id, kind: 'trip', title: 'Whitby', says: '', day: null, until: null, href: null, names: [] }, ties, with: [] }
    : { name: { id, name: `Name ${id}`, type: 'person', group: 'person', summary: null, things: 1 }, thing: null, ties, with: [] };
  return { ok: true, data: about };
};
const ids = (w: GraphWalk) => w.graph!.nodes.map((n) => n.id);

describe('a walk over the graph', () => {
  it('picks and grows at a press, and lets go at the next without undrawing', async () => {
    const w = new GraphWalk(ask);
    await w.startAt('me');
    expect([ids(w).length, w.picked.length, w.left('me')]).toEqual([9, 0, 2]);
    await w.press('a0');
    await w.press('a1');
    expect(w.picked.map((p) => p.id)).toEqual(['a0', 'a1']);
    expect(w.current?.name?.id).toBe('a1');
    const drawn = ids(w);
    await w.press('a1');
    expect(w.picked.map((p) => p.id)).toEqual(['a0']);
    expect([ids(w), w.current?.name?.id]).toEqual([drawn, 'a0']);
    w.clear();
    expect([w.picked, w.current?.name?.id]).toEqual([[], 'me']);
    await w.more('me');
    expect(ids(w)).toContain('a9');
  });

  it('draws one pressed in a list, and leaves out one that has gone', async () => {
    const w = new GraphWalk(ask);
    await w.startAt('me');
    await w.press('far', { label: 'Far', group: 'person', how: null });
    expect([ids(w).includes('far'), w.has('far'), w.left('me')]).toEqual([true, true, 2]);
    await w.press('nobody');
    expect(w.has('nobody')).toBe(false);
    await w.press('gone', { label: 'Gone', group: 'person', how: null });
    expect([w.has('gone'), w.problem]).toEqual([false, 'That is no longer in the graph.']);
  });

  it('opens a trip on the graph without picking it', async () => {
    const w = new GraphWalk(ask);
    await w.startAt('me');
    await w.press('a0');
    expect(w.graph!.nodes.find((n) => n.id === 'trip:1')?.label).toBe('Trip: Whitby');
    await w.press('trip:1');
    expect([w.picked.map((p) => p.id), w.current?.thing?.ref, ids(w).includes('b1')]).toEqual([['a0'], 'trip:1', true]);
    const t = new GraphWalk(ask);
    await t.startAt('trip:1');
    expect(t.start).toBe('trip:1');
  });

  it('starts from words, which cannot be picked, and stops at the most', async () => {
    const w = new GraphWalk(ask);
    w.startWith('oak', Array.from({ length: 12 }, (_, i) => ({ id: `t${i}`, label: `t${i}`, group: 'topic', how: null })));
    await w.press(WORDS_ID);
    expect([w.picked.length, ids(w).length]).toEqual([0, 13]);
    for (let i = 0; i <= PICKS_MAX; i++) await w.press(`t${i}`);
    expect(w.picked).toHaveLength(PICKS_MAX);
  });

  it('drops a word the pick has answered', () => {
    const p = [{ id: 'x', name: 'Oak School', group: 'organisation' as const }];
    expect([wordsLeft('oak trip', p), wordsLeft('oak', p), wordsLeft('oak', [])]).toEqual(['trip', '', 'oak']);
  });
});
