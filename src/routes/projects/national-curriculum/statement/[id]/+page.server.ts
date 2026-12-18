import { error } from '@sveltejs/kit';
import type { PageServerLoad } from './$types';
import { compareStatements, isStatutory, URI_BASE } from '$lib/curriculum/query';
import { ds, statementRow, strandById, subStrandById, vocabulary } from '$lib/curriculum/view.server';
import { statementById } from '$lib/curriculum/query';

// One content statement in full, at an address built from the dataset's own
// identifier, so a link here names the same thing the dataset's IRI does.
export const load: PageServerLoad = async ({ params }) => {
  const st = statementById(ds).get(params.id);
  if (!st) error(404, 'No such statement in this release');

  const strand = strandById(ds).get(st.strand)!;
  const subStrand = st.subStrand ? (subStrandById(ds).get(st.subStrand) ?? null) : null;
  const subjects = ds.subjects.filter((s) => strand.subjects.includes(s.id)).map((s) => ({ id: s.id, name: s.name }));

  // Its neighbours in the same sub-strand (or strand), in the explorer's order.
  const siblings = ds.statements
    .filter((x) => x.strand === st.strand && (x.subStrand ?? null) === (st.subStrand ?? null))
    .sort(compareStatements(ds));
  const at = siblings.findIndex((x) => x.id === st.id);

  return {
    ...vocabulary(),
    uri: URI_BASE + st.id,
    statement: st,
    statutory: isStatutory(st.status),
    status: ds.statuses.find((s) => s.id === st.status)!,
    tier: ds.tiers.find((t) => t.id === st.tier)!,
    strand: { id: strand.id, name: strand.name, description: strand.description ?? null },
    subStrand: subStrand ? { id: subStrand.id, name: subStrand.name, description: subStrand.description ?? null } : null,
    stem: subStrand?.stem ?? strand.stem ?? null,
    subjectList: subjects,
    selection: st.selection ? (ds.selectionGuidance.find((g) => g.name === st.selection) ?? null) : null,
    position: { at: at + 1, of: siblings.length },
    prev: at > 0 ? statementRow(siblings[at - 1]) : null,
    next: at < siblings.length - 1 ? statementRow(siblings[at + 1]) : null,
  };
};
