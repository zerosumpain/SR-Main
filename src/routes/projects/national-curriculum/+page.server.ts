import type { PageServerLoad } from './$types';
import { facetCounts, filterStatements, groupStatements, hasFilters, PAGE_LIMIT, parseFilters, yearCoverage } from '$lib/curriculum/query';
import { ds, groupView, strandById, vocabulary } from '$lib/curriculum/view.server';

// The explorer. Every filter is in the URL, so a view is a link, the page
// renders without script, and the export endpoint reads the same filters.
export const load: PageServerLoad = async ({ url }) => {
  const filters = parseFilters(url.searchParams, ds);
  const all = url.searchParams.get('all') === '1';
  const matched = filterStatements(ds, filters);
  const shown = all ? matched : matched.slice(0, PAGE_LIMIT);
  const counts = facetCounts(ds, filters);
  const coverage = yearCoverage(ds);
  const strands = strandById(ds);

  const subject = filters.subject ? ds.subjects.find((s) => s.id === filters.subject)! : null;
  const strandList = subject
    ? ds.strands
        .filter((s) => s.subjects.includes(subject.id))
        .map((s) => ({ id: s.id, name: s.name, count: counts.strand[s.id] ?? 0 }))
        .sort((a, b) => a.name.localeCompare(b.name))
    : [];

  // With nothing chosen the page is a map of subjects, not 2,055 statements.
  const overview = !hasFilters(filters)
    ? ds.subjects.map((s) => {
        const sts = ds.statements.filter((st) => strands.get(st.strand)?.subjects.includes(s.id));
        return {
          id: s.id,
          name: s.name,
          group: s.group,
          statements: sts.length,
          strands: ds.strands.filter((t) => t.subjects.includes(s.id)).length,
          ks: ds.keyStages.filter((k) => sts.some((st) => st.ks.includes(k.id))).map((k) => k.id),
          byYear: coverage[s.id]?.withYears > 0,
        };
      })
    : null;

  return {
    ...vocabulary(),
    filters,
    total: matched.length,
    truncated: shown.length < matched.length,
    groups: overview ? [] : groupStatements(ds, shown).map(groupView),
    counts,
    overview,
    strands: strandList,
    subject: subject
      ? {
          id: subject.id,
          name: subject.name,
          group: subject.group,
          rationale: subject.rationale ?? null,
          aims: subject.aims ?? [],
          keyStages: subject.keyStages ?? [],
          practice: subject.practice ?? null,
          glossary: subject.glossary?.length ?? 0,
          byYear: (coverage[subject.id]?.withYears ?? 0) > 0,
        }
      : null,
    strandName: filters.strand ? (strands.get(filters.strand)?.name ?? null) : null,
  };
};
