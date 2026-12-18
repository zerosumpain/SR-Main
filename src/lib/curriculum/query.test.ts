import { describe, expect, it } from 'vitest';
import { dataset as ds } from './dataset.server';
import {
  EMPTY_FILTERS,
  exportRows,
  facetCounts,
  filterSearch,
  filterStatements,
  fold,
  groupStatements,
  parseFilters,
  progression,
  toCsv,
  yearCoverage,
} from './query';

const params = (s: string) => new URLSearchParams(s);

describe('the committed dataset', () => {
  it('matches the release counts it was built from', () => {
    const c = ds.release.counts;
    expect(ds.statements).toHaveLength(c.statements);
    expect(ds.subjects).toHaveLength(c.subjects);
    expect(ds.strands).toHaveLength(c.strands);
    expect(ds.statements.reduce((n, s) => n + (s.subs?.length ?? 0), 0)).toBe(c.subStatements);
    expect(c.statements).toBe(2055);
  });

  it('places every statement in a key stage, a known strand and a subject', () => {
    const strands = new Set(ds.strands.map((s) => s.id));
    for (const st of ds.statements) {
      expect(st.ks.length).toBeGreaterThan(0);
      expect(strands.has(st.strand)).toBe(true);
    }
    for (const s of ds.strands) expect(s.subjects.length).toBeGreaterThan(0);
  });

  it('has unique statement ids', () => {
    expect(new Set(ds.statements.map((s) => s.id)).size).toBe(ds.statements.length);
  });
});

describe('parseFilters', () => {
  it('keeps known values and drops unknown ones', () => {
    const f = parseFilters(params('subject=mathematics&ks=ks9&tier=higher&statutory=maybe&q=  fractions '), ds);
    expect(f).toEqual({ ...EMPTY_FILTERS, subject: 'mathematics', tier: 'higher', q: 'fractions' });
  });

  it('drops a strand that is not in the chosen subject', () => {
    const history = ds.strands.find((s) => s.subjects.includes('history'))!;
    expect(parseFilters(params(`subject=mathematics&strand=${history.id}`), ds).strand).toBeNull();
    expect(parseFilters(params(`subject=history&strand=${history.id}`), ds).strand).toBe(history.id);
  });

  it('keeps the year when a key stage disagrees with it', () => {
    const f = parseFilters(params('ks=ks3&year=y1'), ds);
    expect(f.year).toBe('y1');
    expect(f.ks).toBeNull();
  });
});

describe('filterSearch', () => {
  it('writes keys in a fixed order and omits empty ones', () => {
    expect(filterSearch({ ...EMPTY_FILTERS, q: 'a b', subject: 'music' })).toBe('?subject=music&q=a+b');
    expect(filterSearch(EMPTY_FILTERS)).toBe('');
  });

  it('clears the strand when the subject changes, and the year when a key stage is picked', () => {
    const f = { ...EMPTY_FILTERS, subject: 'music', strand: 'x', year: 'y3' as const };
    expect(filterSearch(f, { subject: 'art-and-design' })).toBe('?subject=art-and-design&year=y3');
    expect(filterSearch(f, { ks: 'ks2' })).toBe('?subject=music&strand=x&ks=ks2');
  });
});

describe('filtering', () => {
  it('narrows by subject, key stage, tier and status', () => {
    const maths = filterStatements(ds, { ...EMPTY_FILTERS, subject: 'mathematics' });
    expect(maths.length).toBeGreaterThan(100);
    const ks1 = filterStatements(ds, { ...EMPTY_FILTERS, subject: 'mathematics', ks: 'ks1' });
    expect(ks1.length).toBeGreaterThan(0);
    expect(ks1.length).toBeLessThan(maths.length);
    expect(ks1.every((s) => s.ks.includes('ks1'))).toBe(true);
    const higher = filterStatements(ds, { ...EMPTY_FILTERS, tier: 'higher' });
    expect(higher.every((s) => s.tier === 'higher')).toBe(true);
  });

  it('searches statements, sub-statements and examples, ignoring case and accents', () => {
    const found = filterStatements(ds, { ...EMPTY_FILTERS, q: 'PHOTOSYNTHESIS' });
    expect(found.length).toBeGreaterThan(0);
    expect(fold('être')).toBe('etre');
    expect(filterStatements(ds, { ...EMPTY_FILTERS, q: 'zzzzqqq' })).toEqual([]);
  });

  it('orders by key stage first', () => {
    const maths = filterStatements(ds, { ...EMPTY_FILTERS, subject: 'mathematics' });
    const order = maths.map((s) => Number(s.ks[0].slice(2)));
    expect(order).toEqual([...order].sort((a, b) => a - b));
  });

  it('counts each facet against the other filters', () => {
    const f = { ...EMPTY_FILTERS, subject: 'mathematics', ks: 'ks1' as const };
    const counts = facetCounts(ds, f);
    // the key stage counts ignore the chosen key stage
    expect(counts.ks.ks2).toBeGreaterThan(0);
    expect(counts.statutory.statutory + counts.statutory['non-statutory']).toBe(filterStatements(ds, f).length);
  });

  it('groups by strand and sub-strand with the stem', () => {
    const groups = groupStatements(ds, filterStatements(ds, { ...EMPTY_FILTERS, subject: 'mathematics' }));
    expect(groups.length).toBeGreaterThan(3);
    expect(groups.some((g) => g.stem === 'Pupils should be taught')).toBe(true);
    expect(groups.reduce((n, g) => n + g.statements.length, 0)).toBe(filterStatements(ds, { ...EMPTY_FILTERS, subject: 'mathematics' }).length);
  });
});

describe('progression', () => {
  it('lays a strand across key stages and places every statement', () => {
    const strand = ds.strands.find((s) => s.subjects.includes('mathematics'))!;
    const p = progression(ds, 'mathematics', strand.id, 'ks');
    expect(p.columns.length).toBeGreaterThan(1);
    expect(p.unplaced).toEqual([]);
    const placed = new Set(p.rows.flatMap((r) => r.cells.flat()).map((s) => s.id));
    expect(placed.size).toBe(ds.statements.filter((s) => s.strand === strand.id).length);
  });

  it('lays a strand by year where the subject has years', () => {
    const cov = yearCoverage(ds);
    const subject = Object.entries(cov).find(([, c]) => c.withYears > 0)![0];
    const strand = ds.strands.find((s) => s.subjects.includes(subject) && ds.statements.some((st) => st.strand === s.id && st.years?.length))!;
    const p = progression(ds, subject, strand.id, 'year');
    expect(p.columns.every((c) => c.id.startsWith('y'))).toBe(true);
    expect(p.rows.flatMap((r) => r.cells.flat()).length).toBeGreaterThan(0);
  });
});

describe('export', () => {
  it('writes one CSV row per statement with the dataset IRI, escaping quotes and formulas', () => {
    const sts = filterStatements(ds, { ...EMPTY_FILTERS, subject: 'music' });
    const rows = exportRows(ds, sts);
    expect(rows[0].uri).toMatch(/^https:\/\/nationalcurriculum\.uk\/id\/2028\/contentdescriptor-/);
    const csv = toCsv([{ ...rows[0], statement: 'say "hi", then =SUM(A1)' }, { ...rows[0], statement: '=1+1' }]);
    expect(csv).toContain('"say ""hi"", then =SUM(A1)"');
    expect(csv).toContain(",'=1+1,");
    expect(csv.split('\r\n')[0]).toBe(Object.keys(rows[0]).join(','));
  });
});
