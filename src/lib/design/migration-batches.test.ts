import { describe, expect, it } from 'vitest';
import { MIGRATION_BATCHES, routeInBatch } from './migration-batches';
import { designReport } from './report';

describe('migration batches', () => {
  it('give every page that is not done a batch', () => {
    const structural = MIGRATION_BATCHES.filter((b) => b.routes);
    const orphans = designReport.pages
      .filter((p) => !p.onLayout || !p.layout)
      .filter((p) => !p.route.startsWith('/games'))
      .filter((p) => !structural.some((b) => routeInBatch(p.route, b)));
    expect(orphans.map((p) => p.route)).toEqual([]);
  });

  it('put a page in at most one structural batch', () => {
    for (const p of designReport.pages) {
      const hits = MIGRATION_BATCHES.filter((b) => routeInBatch(p.route, b)).map((b) => b.id);
      expect(hits.length, `${p.route}: ${hits.join(', ')}`).toBeLessThanOrEqual(1);
    }
  });

  it('match / only exactly', () => {
    const landing = MIGRATION_BATCHES.find((b) => b.id === 'B6')!;
    expect(routeInBatch('/', landing)).toBe(true);
    expect(routeInBatch('/jkai', landing)).toBe(false);
  });
});
