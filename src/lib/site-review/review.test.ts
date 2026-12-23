import { describe, expect, it, vi } from 'vitest';
import type OpenAI from 'openai';

const replies: string[] = [];
const prompts: string[] = [];
let canRead = true;
vi.mock('$lib/llm/tool-loop', () => ({
  runToolLoop: async (o: { messages: Array<{ content: string }>; execute: (c: { name: string; args: Record<string, unknown> }) => Promise<string> }) => {
    prompts.push(o.messages[0].content);
    if (prompts.length === 1 && canRead) {
      await o.execute({ name: 'read_file', args: { repo: 'SR-Main', path: 'src/a.ts' } });
      await o.execute({ name: 'read_file', args: { repo: 'SR-Main', path: 'gone.ts' } });
    }
    return { reply: replies.shift() ?? '', usage: { prompt: 10, completion: 5 } };
  },
}));

import { reviewUnit, type ReviewInput } from './review';

const surface = { id: '/releases', title: 'Shipped', kind: 'page', repo: 'SR-Main', paths: ['/releases'], does: ['The release log'] };
const input = (): ReviewInput => ({
  today: '2026-12-23',
  unit: { id: '/releases', title: 'Shipped', surfaceIds: ['/releases'], every: 30, busy: 13 },
  surfaces: [surface],
  states: new Map([['/releases', { id: '/releases', use: { mine: 13, others: 2, mineBefore: 0, othersBefore: 0 }, changes: { count: 1, last: '2026-12-01', titles: ['x'] }, asks: [{ at: '2026-12-07', text: 'what is not live' }], trouble: [] }]]),
  before: ['An old idea (he said no)'],
  code: { list: async () => '', find: async () => '', read: async (_r, p) => { if (p === 'gone.ts') throw new Error('no such file'); return 'code'; } },
});
const voice = { client: {} as OpenAI, model: 'm' };
const idea = (title: string) => ({ title: `Idea number ${title}`, pattern: 'by_hand', problem: 'He asked twice which changes were not live yet.', facts: ['S1', 'F1'], change: 'The page lists merged changes that have not gone live.', page: '/releases', repo: 'SR-Main', size: 'small', smallest: 'One line for each app.', measure: { what: 'Sessions asking what is not live', now: 2, target: 0 } });
const run = async (...r: unknown[]) => {
  replies.splice(0, replies.length, ...r.map((x) => (typeof x === 'string' ? x : JSON.stringify(x))));
  prompts.length = 0;
  return reviewUnit(input(), voice, voice);
};

describe('one review', () => {
  it('puts the best survivor first, and shows the critic what the writer read', async () => {
    const out = await run({ ideas: [idea('A'), idea('B')] }, { verdicts: [{ idea: 1, verdict: 'kill', worth: 2, why: 'exists' }, { idea: 2, verdict: 'keep', worth: 5, why: 'real' }] });
    expect(out.dropped).toEqual([]);
    expect(out.ideas.map((i) => [i.idea.title, i.verdict.keep])).toEqual([['Idea number B', true], ['Idea number A', false]]);
    expect(prompts[0]).toContain('An old idea (he said no)');
    expect(prompts[1]).toContain('src/a.ts');
    expect(prompts[1]).not.toContain('gone.ts');
    expect(out).toMatchObject({ tokens: 30, toolCalls: 2, error: null });
  });
  it('keeps nothing when the critic cannot be read', async () => {
    const out = await run({ ideas: [idea('A')] }, 'sorry');
    expect(out.ideas[0].verdict.keep).toBe(false);
    expect(out.error).toMatch(/critic/);
  });
  it('puts nothing forward when it could not open the code', async () => {
    canRead = false;
    const out = await run({ ideas: [idea('A')] });
    canRead = true;
    expect(out).toMatchObject({ ideas: [], error: expect.stringMatching(/could not open/) });
    expect(prompts).toHaveLength(1);
  });
  it('does not call the critic when there is nothing to judge', async () => {
    const out = await run({ ideas: [], nothing: 'It is fine.' });
    expect(prompts).toHaveLength(1);
    expect(out).toMatchObject({ ideas: [], nothing: 'It is fine.' });
  });
});
