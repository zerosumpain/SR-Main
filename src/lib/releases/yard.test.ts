import { describe, expect, it } from 'vitest';
import { chartHref, monthDates, monthHref } from './chart-links';
import { HIGHEST, leadKind, share, yard } from './yard';

const week = (w: string, kinds: Record<string, number>) => ({ week: w, deploys: 1, shipped: 0, insertions: 0, deletions: 0, kinds });
const height = (crates: { n: number }[]) => crates.reduce((n, c) => n + c.n, 0);

describe('the yard', () => {
  it('draws every stack as the whole of its week, never more', () => {
    const { per, stacks, high } = yard([week('2026-W38', { feature: 101, fix: 77, chore: 3 }), week('2026-W39', { fix: 1 })], 'changes');
    for (const s of stacks) expect(height(s.crates)).toBe(Math.ceil(s.total / per));
    expect(high).toBeLessThanOrEqual(HIGHEST);
    expect(stacks[1].crates).toEqual([{ paint: 'pale', n: 1 }]);
  });

  it('leaves an empty week empty', () => {
    expect(yard([week('2026-W38', {})], 'changes').stacks[0].crates).toEqual([]);
    expect(share([{ paint: 'ink', n: 0 }], 10)).toEqual([]);
  });

  it('names a month once, on the first week that starts in it', () => {
    const { stacks } = yard(['2026-W35', '2026-W36', '2026-W37'].map((w) => week(w, {})), 'changes');
    expect(stacks.map((s) => s.month)).toEqual(['2026-08', null, '2026-09']);
  });

  it('knows a release by its most telling kind', () => {
    expect(leadKind(['chore', 'fix', 'feature'])).toBe('feature');
    expect(leadKind([])).toBeNull();
  });
});

describe('the links it makes', () => {
  const filters = { repo: 'zerosumpain/SR-Drive', kind: 'fix', q: '', from: '', to: '' };

  it('keep the repository', () => {
    expect(chartHref(filters, { q: 'x' })).toBe('/releases?q=x&repo=zerosumpain%2FSR-Drive&kind=fix#release-log');
  });

  it('take a month off when it is already picked', () => {
    expect(monthDates('2028-02')).toEqual({ from: '2028-02-01', to: '2028-02-29' });
    expect(monthHref(filters, '2026-11')).toContain('from=2026-11-01&to=2026-11-30');
    expect(monthHref({ ...filters, ...monthDates('2026-11') }, '2026-11')).not.toContain('from=');
  });
});
