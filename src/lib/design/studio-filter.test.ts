import { describe, expect, it } from 'vitest';
import { GRID_TOKENS } from './studio';
import { accentsCovering, areasCovering, movedTokens, reportReaches, routeFor, shownTokens } from './studio-filter';

const tok = (name: string) => GRID_TOKENS.find((t) => t.name === name)!;
const home = { route: '/', onLayout: true, grids: { chips: 1, cols: 3, split: 2, 'split/even': 2, tiles: 1 } };
const STREAM = ['--layout-gap'];

describe('what the report says reaches a page', () => {
  it('counts the layout it wears and the kinds of grid on it', () => {
    expect(reportReaches(tok('--layout-gap'), home, STREAM)).toBe(true);
    expect(reportReaches(tok('--tile-gap'), home, STREAM)).toBe(true);
    expect(reportReaches(tok('--layout-split-lead'), home, STREAM)).toBe(true);
    expect(reportReaches(tok('--layout-rail'), home, STREAM)).toBe(false);
    expect(reportReaches(tok('--layout-label'), home, STREAM)).toBe(false);
  });

  it('follows a layout chosen in the draft', () => {
    expect(reportReaches(tok('--layout-rail'), home, ['--layout-gap', '--layout-rail'])).toBe(true);
    expect(reportReaches(tok('--layout-gap'), { ...home, onLayout: false, grids: {} }, STREAM)).toBe(false);
  });
});

describe('which settings show', () => {
  it('uses the report until the preview has been checked, then what moved', () => {
    const byReport = shownTokens(GRID_TOKENS, home, STREAM, null);
    expect(byReport.has('--tile-gap')).toBe(true);
    expect(byReport.has('--layout-rail')).toBe(false);
    // The preview found a hand-written grid the report missed, and that the gap did nothing.
    const live = shownTokens(GRID_TOKENS, home, STREAM, new Set(['--layout-rail', '--tile-gap']));
    expect([...live].sort()).toEqual(['--layout-rail', '--tile-gap']);
  });

  it('keeps a setting pointed at, whatever the check said', () => {
    expect(shownTokens(GRID_TOKENS, home, STREAM, new Set(), ['--layout-aside']).has('--layout-aside')).toBe(true);
  });

  it('counts a token as moving anything when any fingerprint differs', () => {
    const base = ['a|1', 'b|2'];
    const moved = movedTokens({
      '--x': { base, runs: [['a|1', 'b|2'], ['a|1', 'b|3']] },
      '--y': { base, runs: [base, base] },
      '--z': { base, runs: [['a|1']] },
      // The page moved on between tokens: compared with its own rest, not the first.
      '--w': { base: ['a|5', 'b|2'], runs: [['a|5', 'b|2']] },
    });
    expect([...moved].sort()).toEqual(['--x', '--z']);
  });
});

describe('the page in the preview', () => {
  const routes = ['/', '/blog', '/blog/[slug]', '/blog/tag/[tag]', '/news/[source]/[id]', '/docs/[...path]', '/trips/[id]/places', '/a/[[lang]]/b'];

  it('finds the report route for a followed link', () => {
    expect(routeFor('/blog', routes)).toBe('/blog');
    expect(routeFor('/blog/', routes)).toBe('/blog');
    expect(routeFor('/blog/a-post', routes)).toBe('/blog/[slug]');
    expect(routeFor('/blog/tag/svelte', routes)).toBe('/blog/tag/[tag]');
    expect(routeFor('/news/bbc/42', routes)).toBe('/news/[source]/[id]');
    expect(routeFor('/docs/one/two', routes)).toBe('/docs/[...path]');
    expect(routeFor('/trips/7/places', routes)).toBe('/trips/[id]/places');
    expect(routeFor('/a/en/b', routes)).toBe('/a/[[lang]]/b');
    expect(routeFor('/a/b', routes)).toBe('/a/[[lang]]/b');
    expect(routeFor('/nowhere/at/all', routes)).toBeNull();
    expect(routeFor('/trips/7', routes)).toBeNull();
  });

  it('lists the page colours in force on it, most specific first', () => {
    const accents = [{ route: '/home' }, { route: '/blog' }, { route: '/home/people' }, { route: '/' }];
    expect(accentsCovering(accents, '/home/people/places')).toEqual([2, 0]);
    expect(accentsCovering(accents, '/')).toEqual([3]);
    expect(accentsCovering(accents, '/projects')).toEqual([]);
  });

  it('offers the parts of the site it is in that have no colour yet', () => {
    const areas = [
      { label: 'Home', route: '/home' },
      { label: 'People', route: '/home/people' },
      { label: 'Blog', route: '/blog' },
    ];
    expect(areasCovering(areas, '/home/people/places', []).map((a) => a.label)).toEqual(['People', 'Home']);
    expect(areasCovering(areas, '/home/people/places', [{ route: '/home/people' }]).map((a) => a.label)).toEqual(['Home']);
  });
});
