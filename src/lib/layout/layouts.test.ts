import { describe, expect, it } from 'vitest';
import { LAYOUTS, LAYOUT_NAMES, REGIONS, isRectangular, resolveAreas, type Region } from './layouts';

const all = new Set<Region>(REGIONS);
const subsets = (): Set<Region>[] => {
  const optional = REGIONS.filter((r) => r !== 'head' && r !== 'main');
  return Array.from({ length: 1 << optional.length }, (_, m) => new Set<Region>(['head', 'main', ...optional.filter((_, i) => m & (1 << i))]));
};

describe('stock layouts', () => {
  it('every layout map is rectangular and rows match the column count', () => {
    for (const name of LAYOUT_NAMES) {
      const def = LAYOUTS[name];
      expect(isRectangular(def.rows), name).toBe(true);
      for (const row of def.rows) expect(row.length, name).toBe(def.columns.length);
    }
  });

  it('resolves to a valid grid for every combination of regions, and always places main', () => {
    for (const name of LAYOUT_NAMES) {
      for (const present of subsets()) {
        const r = resolveAreas(LAYOUTS[name], present);
        expect(r.placed, `${name} ${[...present]}`).toContain('main');
        for (const p of present) if (p !== 'head') expect(r.placed, `${name} ${[...present]} ${p}`).toContain(p);
        if (r.areas) {
          const rows = r.areas.match(/"([^"]+)"/g)!.map((q) => q.slice(1, -1).split(' '));
          expect(isRectangular(rows), `${name} ${[...present]}`).toBe(true);
          for (const row of rows) expect(row.length).toBe(r.columns.split(/ (?![^(]*\))/).length);
        }
      }
    }
  });

  it('closes up a missing column: reader without contents is text plus notes', () => {
    const r = resolveAreas(LAYOUTS.reader, new Set<Region>(['main', 'aside']));
    expect(r.columns).toBe('minmax(0, 1fr) var(--layout-aside)');
    expect(r.areas).toBe('"main aside"');
  });

  it('a one-column result needs no area map', () => {
    expect(resolveAreas(LAYOUTS.companion, new Set<Region>(['main'])).areas).toBe('');
    expect(resolveAreas(LAYOUTS.stream, all).areas).toBe('');
  });
});
