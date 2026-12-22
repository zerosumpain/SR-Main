import { describe, expect, it } from 'vitest';
import { HALF_LIFE_MS, SAME_VISIT_MS, TALLY_KEPT, asTally, owningHref, ranked, scoreAt, withVisit, type Tally } from './usage';

const DAY = 86_400_000;

describe('place usage', () => {
  it('halves a score every fortnight', () => {
    expect(scoreAt({ s: 8, t: 0 }, HALF_LIFE_MS)).toBeCloseTo(4);
    expect(scoreAt(undefined, 5)).toBe(0);
  });

  it('ranks a current habit above an old one', () => {
    let t: Tally = {};
    for (let i = 0; i < 30; i++) t = withVisit(t, '/old', i * DAY);
    for (let i = 0; i < 6; i++) t = withVisit(t, '/new', (90 + i) * DAY);
    expect(ranked(t, 96 * DAY)).toEqual(['/new', '/old']);
  });

  it('does not count a reload', () => {
    const once = withVisit({}, '/a', 1000);
    expect(withVisit(once, '/a', 1000 + SAME_VISIT_MS - 1)).toBe(once);
  });

  it('never grows past its cap', () => {
    let t: Tally = {};
    for (let i = 0; i < TALLY_KEPT + 20; i++) t = withVisit(t, `/p${i}`, i * DAY);
    expect(Object.keys(t)).toHaveLength(TALLY_KEPT);
    expect(t['/p0']).toBeUndefined();
  });

  it('drops malformed stored values', () => {
    expect(asTally({ '/a': { s: 1, t: 2 }, b: { s: 1, t: 2 }, '/c': null, '/d': { s: 'x', t: 1 }, '/e': { s: Infinity, t: 1 } })).toEqual({ '/a': { s: 1, t: 2 } });
    expect(asTally('nonsense')).toEqual({});
  });

  it('files a deep page under the place that owns it', () => {
    const known = ['/', '/projects', '/projects/spend', '/admin'];
    expect(owningHref('/projects/spend/payee/x?tx=1', known)).toBe('/projects/spend');
    expect(owningHref('/projects/spending', known)).toBe('/projects');
    expect(owningHref('/', known)).toBe('/');
    expect(owningHref('/nowhere', known)).toBeNull();
  });
});
