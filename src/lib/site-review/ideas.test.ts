import { describe, expect, it } from 'vitest';
import { ideaBrief, parseIdeas, parseVerdicts } from './ideas';

const idea = {
  title: 'See what isn’t live yet, on one page', pattern: 'by_hand', problem: 'You asked which changes were not live on 6, 7 and 13 December.', facts: ['S1', 'F1'],
  change: 'The releases page gains a list of merged changes that have not deployed, by app.', page: '/releases', repo: 'zerosumpain/SR-Main', size: 'medium',
  smallest: 'A line per app: live, or waiting since when.', measure: { what: 'Sessions asking what is not live', now: '5 a month', target: '0' },
};
const checks = { issued: new Set(['S1', 'S2', 'F1']), repos: new Set(['SR-Main', 'wildmind']) };
const one = (over: Record<string, unknown>) => parseIdeas({ ideas: [{ ...idea, ...over }] }, checks);

describe('the idea standard', () => {
  it('passes a whole one, with the repository in the register’s spelling', () => {
    expect(one({}).ideas[0]).toMatchObject({ repo: 'SR-Main', size: 'medium' });
  });
  it.each([
    [{ facts: ['S9'] }, /never shown/],
    [{ facts: ['F1'] }, /rests on no signal/],
    [{ facts: [] }, /rests on no signal/],
    [{ pattern: 'nice_to_have' }, /six patterns/],
    [{ repo: 'someone/else' }, /no repository/],
    [{ smallest: '' }, /no smallest/],
    [{ measure: { what: 'You feel happier', now: 'sad', target: 'happier' } }, /no number/],
    [{ size: 'huge' }, /no size/],
  ])('drops one with %j', (over, why) => {
    const r = one(over);
    expect(r.ideas).toEqual([]);
    expect(r.dropped[0]).toMatch(why);
  });
  it('takes a bare number as a number', () => {
    expect(one({ measure: { what: 'Sessions asking what is not live', now: 5, target: 0 } }).ideas[0].measure).toMatchObject({ now: '5', target: '0' });
  });
  it('writes the brief from the facts, not from their numbers', () => {
    expect(ideaBrief(one({}).ideas[0], new Map([['S1', 'Shipped: asked on 6 Dec'], ['F1', 'SR-Main: src/x.ts']]))).toContain('- Shipped: asked on 6 Dec');
  });
});

describe('the critic', () => {
  it('kills what it does not score, scores low, or says to kill', () => {
    const v = parseVerdicts({ verdicts: [{ idea: 1, verdict: 'keep', worth: 4, why: 'x' }, { idea: 2, verdict: 'keep', worth: 3, why: 'x' }, { idea: 3, verdict: 'kill', worth: 5, why: 'x' }] }, 4);
    expect(v.map((x) => x.keep)).toEqual([true, false, false, false]);
    expect(parseVerdicts(null, 1)[0].keep).toBe(false);
  });
});
