import type { PageServerLoad } from './$types';
import { facetCounts, parseFilters, progression, yearCoverage } from '$lib/curriculum/query';
import { ds, statementRow, vocabulary } from '$lib/curriculum/view.server';

// How one strand builds from key stage to key stage (or year to year, for the
// subjects the dataset gives by year). Reads the explorer's filters, so the
// status and tier choices carry across; it needs a subject and a strand, and
// picks the first of each when the URL names none.
export const load: PageServerLoad = async ({ url }) => {
  const filters = parseFilters(url.searchParams, ds);
  const subject = ds.subjects.find((s) => s.id === filters.subject) ?? ds.subjects.find((s) => s.id === 'mathematics')!;
  const strands = ds.strands.filter((t) => t.subjects.includes(subject.id)).sort((a, b) => a.name.localeCompare(b.name));
  const strand = strands.find((t) => t.id === filters.strand) ?? strands[0];
  const byYear = (yearCoverage(ds)[subject.id]?.withYears ?? 0) > 0;
  const by: 'ks' | 'year' = byYear && url.searchParams.get('by') === 'year' ? 'year' : 'ks';
  const scoped = { ...filters, subject: subject.id, strand: strand.id, ks: null, year: null };
  const grid = progression(ds, subject.id, strand.id, by, scoped);
  const counts = facetCounts(ds, { ...scoped, strand: null });

  return {
    ...vocabulary(),
    filters: scoped,
    subjectId: subject.id,
    subjectName: subject.name,
    strandId: strand.id,
    strandName: strand.name,
    strandDescription: strand.description ?? null,
    strands: strands.map((t) => ({ id: t.id, name: t.name, count: counts.strand[t.id] ?? 0 })),
    by,
    byYear,
    columns: grid.columns,
    rows: grid.rows.map((r) => ({ ...r, cells: r.cells.map((c) => c.map(statementRow)) })),
    unplaced: grid.unplaced.map(statementRow),
  };
};
