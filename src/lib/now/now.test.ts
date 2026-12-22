import { describe, expect, it } from 'vitest';
import { compact, fillDays, hereWords, minusDays, minusViews, modelName, modelShares, percent, stripFigures, topPages, without } from './now';

const names = new Map([
  ['/projects/spine', { label: 'The Spine', href: '/projects/spine' }],
  ['/blog', { label: 'Writing', href: '/blog' }],
]);

describe('the public now figures', () => {
  it('never prints an address it has no name for', () => {
    const top = topPages(
      [
        { path: '/projects/secret-thing', views: 900 },
        { path: '/blog/preview/tok_abc123', views: 50 },
        { path: '/projects/spine/schools?t=tok', views: 20 },
        { path: '/projects/spine/', views: 5 },
        { path: '/', views: 4000 },
        { path: 'nonsense', views: 9 },
      ],
      names,
      5,
    );
    expect(top).toEqual([
      { label: 'Writing', href: '/blog', views: 50 },
      { label: 'The Spine', href: '/projects/spine', views: 25 },
    ]);
    expect(JSON.stringify(top)).not.toMatch(/tok|secret/);
  });

  it('fills quiet days with nought and ends today', () => {
    expect(fillDays([{ date: '2026-12-20', count: 7 }], '2026-12-21', 3)).toEqual([
      { date: '2026-12-19', count: 0 },
      { date: '2026-12-20', count: 7 },
      { date: '2026-12-21', count: 0 },
    ]);
  });

  it('names models plainly and folds the tail', () => {
    expect(modelName('anthropic/claude-haiku-4-5-20251001')).toBe('claude haiku 4.5');
    const shares = modelShares([1, 2, 3, 4, 5, 6].map((n) => ({ model: `m${n}`, calls: n })), 2);
    expect(shares.map((s) => s.name)).toEqual(['m6', 'm5', 'others']);
    expect(shares.reduce((n, s) => n + s.share, 0)).toBeCloseTo(1);
    expect(modelShares([])).toEqual([]);
  });

  it('keeps figures short, and unknown unknown', () => {
    expect([null, 0, 9999, 12_345, 250_400, 999_700, 4_500_000].map(compact)).toEqual(['—', '0', '9,999', '12.3k', '250k', '1m', '4.5m']);
  });

  it('takes my own visits off, and says unknown if it cannot', () => {
    expect(without({ pageviews: 100, visitors: 20 }, { pageviews: 30, visitors: 1 })).toEqual({ views: 70, visitors: 19 });
    expect(without({ pageviews: 100, visitors: 20 }, null)).toBeNull();
    expect(minusViews([{ path: '/a', views: 9 }, { path: '/b', views: 2 }], [{ path: '/a', views: 9 }])).toEqual([{ path: '/a', views: 0 }, { path: '/b', views: 2 }]);
    expect(minusDays([{ date: 'd', count: 3 }], [{ date: 'd', count: 5 }])).toEqual([{ date: 'd', count: 0 }]);
  });

  it('never rounds a failure away', () => {
    expect([1, 0.997, 0.5, 0.001, 0, null].map(percent)).toEqual(['100%', '99%', '50%', '1%', '0%', '—']);
  });
});

describe('who is here', () => {
  it('speaks to the reader, and never makes a lone visitor look like me', () => {
    expect(hereWords(null).value).toBe('—');
    expect(hereWords(0)).toEqual(hereWords(1));
    expect(hereWords(1).sub).toBe('just you, by the look of it');
    expect(hereWords(4)).toEqual({ value: '4', sub: 'people reading, you included' });
  });
  it('leaves a dead source out of the strip as unknown, not nought', () => {
    const strip = stripFigures({ at: '', site: { here: null, day: null, month: null, daily: [], top: [] }, machines: null, news: null, built: null });
    expect(strip).toHaveLength(5);
    expect(strip.every((c) => c.value === null)).toBe(true);
  });
});
