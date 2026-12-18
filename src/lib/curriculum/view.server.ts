// What the explorer pages are sent: the dataset trimmed to what each page
// draws. A statement row carries its sub-statements' text but only counts of
// its examples and guidance; the statement page carries the rest.
import { dataset as ds } from './dataset.server';
import { isStatutory, strandById, subStrandById, type StatementGroup } from './query';
import type { GroupView, Statement, StatementRow } from './types';

export type { GroupView, StatementRow };

export function statementRow(st: Statement): StatementRow {
  return {
    id: st.id,
    text: st.text,
    connector: st.connector,
    type: st.type,
    tier: st.tier,
    statutory: isStatutory(st.status),
    ks: st.ks,
    years: st.years,
    subs: (st.subs ?? []).map((s) => s.text),
    examples: (st.examples?.length ?? 0) + (st.subs ?? []).reduce((n, s) => n + (s.examples?.length ?? 0), 0),
    guidance: (st.guidance?.length ?? 0) + (st.subs ?? []).reduce((n, s) => n + (s.guidance?.length ?? 0), 0),
  };
}

export function groupView(g: StatementGroup): GroupView {
  return {
    key: `${g.strand.id}|${g.subStrand?.id ?? ''}`,
    subject: g.subject,
    strand: { id: g.strand.id, name: g.strand.name },
    subStrand: g.subStrand ? { id: g.subStrand.id, name: g.subStrand.name } : null,
    stem: g.stem,
    statements: g.statements.map(statementRow),
  };
}

/** The lookups every page uses to name things. */
export function vocabulary() {
  return {
    release: ds.release,
    keyStages: ds.keyStages,
    years: ds.years,
    statuses: ds.statuses,
    tiers: ds.tiers,
    subjects: ds.subjects.map((s) => ({ id: s.id, name: s.name, group: s.group })),
    // The 0.1.0 draft marks every content statement statutory; only examples
    // and guidance are non-statutory. A filter with one live choice is noise.
    allStatutory: ds.statements.every((st) => isStatutory(st.status)),
  };
}

export { ds, strandById, subStrandById };
