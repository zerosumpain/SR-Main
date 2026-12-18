// Pure queries over the national curriculum dataset: filters read from and
// written to the URL, matching, grouping, facet counts, the progression grid
// and the export rows. No I/O and no Svelte, so the explorer page, the export
// endpoint and the tests all ask the same questions the same way.

import type { Dataset, KeyStageId, Statement, StatusId, Strand, SubStrand, TierId, YearId } from './types';

export const URI_BASE = 'https://nationalcurriculum.uk/id/2028/';
export const ROUTE = '/projects/national-curriculum';

/** How many statements the explorer draws before asking for "show all". */
export const PAGE_LIMIT = 500;

export type StatutoryFilter = 'statutory' | 'non-statutory';

export interface Filters {
  subject: string | null;
  strand: string | null;
  ks: KeyStageId | null;
  year: YearId | null;
  statutory: StatutoryFilter | null;
  tier: TierId | null;
  q: string;
}

export const EMPTY_FILTERS: Filters = { subject: null, strand: null, ks: null, year: null, statutory: null, tier: null, q: '' };

/** The URL keys, in the order links write them (so equal filters make equal links). */
const KEYS = ['subject', 'strand', 'ks', 'year', 'statutory', 'tier', 'q'] as const;

/**
 * Read filters from a query string, keeping only values the dataset knows.
 * An unknown subject or strand is dropped rather than matching nothing, and a
 * strand that is not in the chosen subject is dropped too.
 */
export function parseFilters(params: URLSearchParams, ds: Dataset): Filters {
  const pick = <T extends string>(key: string, allowed: readonly T[]): T | null => {
    const v = params.get(key);
    return v && (allowed as readonly string[]).includes(v) ? (v as T) : null;
  };
  const subject = pick('subject', ds.subjects.map((s) => s.id));
  let strand = pick('strand', ds.strands.map((s) => s.id));
  if (strand && subject && !strandById(ds).get(strand)?.subjects.includes(subject)) strand = null;
  let ks = pick('ks', ds.keyStages.map((k) => k.id));
  const year = pick('year', ds.years.map((y) => y.id));
  // A year belongs to one key stage; asking for both and disagreeing keeps the year.
  if (year && ks && ds.years.find((y) => y.id === year)?.ks !== ks) ks = null;
  return {
    subject,
    strand,
    ks,
    year,
    statutory: pick('statutory', ['statutory', 'non-statutory'] as const),
    tier: pick('tier', ['all', 'higher'] as const),
    q: (params.get('q') ?? '').trim().slice(0, 200),
  };
}

/** A query string for these filters, with `change` applied; '' when empty. */
export function filterSearch(f: Filters, change: Partial<Filters> = {}): string {
  const next: Filters = { ...f, ...change };
  // Changing subject clears a strand that belonged to the old one.
  if ('subject' in change && change.subject !== f.subject && !('strand' in change)) next.strand = null;
  // A key stage and a year are one choice: picking one clears the other unless both are given.
  if ('ks' in change && !('year' in change)) next.year = null;
  if ('year' in change && change.year && !('ks' in change)) next.ks = null;
  const params = new URLSearchParams();
  for (const key of KEYS) {
    const v = next[key];
    if (v) params.set(key, v);
  }
  const s = params.toString();
  return s ? `?${s}` : '';
}

export function hasFilters(f: Filters): boolean {
  return KEYS.some((k) => Boolean(f[k]));
}

// ——— Indexes, memoised per dataset object.

const cache = new WeakMap<Dataset, { strands: Map<string, Strand>; subStrands: Map<string, SubStrand>; statements: Map<string, Statement>; haystacks: Map<string, string> }>();

function indexes(ds: Dataset) {
  let ix = cache.get(ds);
  if (!ix) {
    const strands = new Map(ds.strands.map((s) => [s.id, s]));
    const subStrands = new Map(ds.subStrands.map((s) => [s.id, s]));
    const haystacks = new Map(
      ds.statements.map((st) => {
        const parts = [
          st.text,
          strands.get(st.strand)?.name,
          st.subStrand ? subStrands.get(st.subStrand)?.name : '',
          ...(st.subs ?? []).flatMap((s) => [s.text, ...Object.values(s.translations ?? {}), ...(s.examples ?? []).map((e) => e.text), ...(s.guidance ?? [])]),
          ...(st.examples ?? []).map((e) => e.text),
          ...(st.guidance ?? []),
        ];
        return [st.id, fold(parts.filter(Boolean).join('\n'))];
      }),
    );
    ix = { strands, subStrands, statements: new Map(ds.statements.map((s) => [s.id, s])), haystacks };
    cache.set(ds, ix);
  }
  return ix;
}

export const strandById = (ds: Dataset) => indexes(ds).strands;
export const subStrandById = (ds: Dataset) => indexes(ds).subStrands;
export const statementById = (ds: Dataset) => indexes(ds).statements;

/** Lower case with accents stripped, so "etre" finds "être". */
export function fold(s: string): string {
  return s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
}

export function searchTerms(q: string): string[] {
  return fold(q)
    .split(/\s+/)
    .map((t) => t.replace(/^["'(]+|["'),.;:]+$/g, ''))
    .filter((t) => t.length > 0);
}

export function isStatutory(status: StatusId): boolean {
  return status === 'stat' || status === 'stat-draft';
}

type Facet = 'subject' | 'strand' | 'ks' | 'year' | 'statutory' | 'tier' | 'q';

/** Does a statement pass every filter except those named in `skip`? */
export function matches(ds: Dataset, st: Statement, f: Filters, skip: Facet[] = []): boolean {
  const on = (k: Facet) => !skip.includes(k);
  if (on('subject') && f.subject && !strandById(ds).get(st.strand)?.subjects.includes(f.subject)) return false;
  if (on('strand') && f.strand && st.strand !== f.strand) return false;
  if (on('ks') && f.ks && !st.ks.includes(f.ks)) return false;
  // Strict: only statements the dataset places in that year. Most subjects
  // are given by key stage only (see yearCoverage).
  if (on('year') && f.year && !st.years?.includes(f.year)) return false;
  if (on('statutory') && f.statutory && isStatutory(st.status) !== (f.statutory === 'statutory')) return false;
  if (on('tier') && f.tier && st.tier !== f.tier) return false;
  if (on('q') && f.q) {
    const hay = indexes(ds).haystacks.get(st.id) ?? '';
    if (!searchTerms(f.q).every((t) => hay.includes(t))) return false;
  }
  return true;
}

/** Reading order: earliest key stage, then earliest year, then A-Z. The
 *  dataset records no order of its own for statements. */
export function compareStatements(ds: Dataset) {
  const ksOrder = new Map(ds.keyStages.map((k, i) => [k.id, i]));
  const yOrder = new Map(ds.years.map((y, i) => [y.id, i]));
  return (a: Statement, b: Statement) =>
    (ksOrder.get(a.ks[0]) ?? 9) - (ksOrder.get(b.ks[0]) ?? 9) ||
    (a.years?.length ? (yOrder.get(a.years[0]) ?? 99) : 99) - (b.years?.length ? (yOrder.get(b.years[0]) ?? 99) : 99) ||
    a.text.localeCompare(b.text, 'en', { sensitivity: 'base' });
}

export function filterStatements(ds: Dataset, f: Filters): Statement[] {
  return ds.statements.filter((st) => matches(ds, st, f)).sort(compareStatements(ds));
}

export interface FacetCounts {
  subject: Record<string, number>;
  strand: Record<string, number>;
  ks: Record<string, number>;
  year: Record<string, number>;
  statutory: Record<StatutoryFilter, number>;
  tier: Record<TierId, number>;
}

/** For each control, how many statements each choice would show given the
 *  OTHER filters, so a control never offers a choice that empties the page
 *  without saying so. */
export function facetCounts(ds: Dataset, f: Filters): FacetCounts {
  const out: FacetCounts = { subject: {}, strand: {}, ks: {}, year: {}, statutory: { statutory: 0, 'non-statutory': 0 }, tier: { all: 0, higher: 0 } };
  const strands = strandById(ds);
  const bump = (r: Record<string, number>, k: string) => (r[k] = (r[k] ?? 0) + 1);
  for (const st of ds.statements) {
    if (matches(ds, st, f, ['subject', 'strand'])) for (const s of strands.get(st.strand)?.subjects ?? []) bump(out.subject, s);
    if (matches(ds, st, f, ['strand'])) bump(out.strand, st.strand);
    if (matches(ds, st, f, ['ks', 'year'])) {
      for (const k of st.ks) bump(out.ks, k);
      for (const y of st.years ?? []) bump(out.year, y);
    }
    if (matches(ds, st, f, ['statutory'])) bump(out.statutory, isStatutory(st.status) ? 'statutory' : 'non-statutory');
    if (matches(ds, st, f, ['tier'])) bump(out.tier, st.tier);
  }
  return out;
}

export interface StatementGroup {
  subject: string | null;
  strand: Strand;
  subStrand: SubStrand | null;
  /** "Pupils should be taught", where the dataset gives one. */
  stem: string | null;
  statements: Statement[];
}

/**
 * Group statements under strand and sub-strand, keeping the order they came in
 * within each group and ordering groups by strand then sub-strand name.
 * With no subject chosen a strand serving two subjects is listed once, under
 * the first.
 */
export function groupStatements(ds: Dataset, statements: Statement[]): StatementGroup[] {
  const strands = strandById(ds);
  const subs = subStrandById(ds);
  const groups = new Map<string, StatementGroup>();
  for (const st of statements) {
    const key = `${st.strand}|${st.subStrand ?? ''}`;
    let g = groups.get(key);
    if (!g) {
      const strand = strands.get(st.strand)!;
      const subStrand = st.subStrand ? (subs.get(st.subStrand) ?? null) : null;
      g = { subject: strand.subjects[0] ?? null, strand, subStrand, stem: subStrand?.stem ?? strand.stem ?? null, statements: [] };
      groups.set(key, g);
    }
    g.statements.push(st);
  }
  const subjectName = new Map(ds.subjects.map((s) => [s.id, s.name]));
  return [...groups.values()].sort(
    (a, b) =>
      (subjectName.get(a.subject ?? '') ?? '').localeCompare(subjectName.get(b.subject ?? '') ?? '') ||
      a.strand.name.localeCompare(b.strand.name) ||
      (a.subStrand ? 1 : 0) - (b.subStrand ? 1 : 0) ||
      (a.subStrand?.name ?? '').localeCompare(b.subStrand?.name ?? ''),
  );
}

/** Which subjects place statements in year groups, and how many of theirs. */
export function yearCoverage(ds: Dataset): Record<string, { withYears: number; total: number }> {
  const out: Record<string, { withYears: number; total: number }> = {};
  const strands = strandById(ds);
  for (const st of ds.statements) {
    for (const s of strands.get(st.strand)?.subjects ?? []) {
      out[s] ??= { withYears: 0, total: 0 };
      out[s].total++;
      if (st.years?.length) out[s].withYears++;
    }
  }
  return out;
}

// ——— Progression: one strand's statements laid across the key stages, or
// across years for a subject the dataset gives by year.

export interface ProgressionColumn {
  id: KeyStageId | YearId;
  label: string;
  ks: KeyStageId;
}

export interface ProgressionRow {
  id: string;
  label: string;
  stem: string | null;
  cells: Statement[][];
}

export interface Progression {
  by: 'ks' | 'year';
  columns: ProgressionColumn[];
  rows: ProgressionRow[];
  /** Statements in the strand the grid could not place (no year when laid by year). */
  unplaced: Statement[];
}

export function progression(ds: Dataset, subject: string, strandId: string, by: 'ks' | 'year', f: Filters = EMPTY_FILTERS): Progression {
  const strand = strandById(ds).get(strandId);
  if (!strand) return { by, columns: [], rows: [], unplaced: [] };
  const statements = ds.statements
    .filter((st) => st.strand === strandId && matches(ds, st, { ...f, subject, strand: strandId, ks: null, year: null }))
    .sort(compareStatements(ds));
  const usedKs = new Set(statements.flatMap((s) => s.ks));
  const usedYears = new Set(statements.flatMap((s) => s.years ?? []));
  const columns: ProgressionColumn[] =
    by === 'year'
      ? ds.years.filter((y) => usedYears.has(y.id)).map((y) => ({ id: y.id, label: y.name, ks: y.ks }))
      : ds.keyStages.filter((k) => usedKs.has(k.id)).map((k) => ({ id: k.id, label: k.name, ks: k.id }));
  const subs = subStrandById(ds);
  const rowIds = [...new Set(statements.map((s) => s.subStrand ?? ''))].sort((a, b) =>
    (subs.get(a)?.name ?? '').localeCompare(subs.get(b)?.name ?? ''),
  );
  const unplaced: Statement[] = [];
  const rows = rowIds.map((rid) => {
    const sub = rid ? subs.get(rid) : undefined;
    const cells = columns.map(() => [] as Statement[]);
    for (const st of statements) {
      if ((st.subStrand ?? '') !== rid) continue;
      const places = by === 'year' ? (st.years ?? []) : st.ks;
      let placed = false;
      columns.forEach((c, i) => {
        if ((places as string[]).includes(c.id)) {
          cells[i].push(st);
          placed = true;
        }
      });
      if (!placed) unplaced.push(st);
    }
    return { id: rid || strand.id, label: sub?.name ?? strand.name, stem: sub?.stem ?? strand.stem ?? null, cells };
  });
  return { by, columns, rows, unplaced };
}

// ——— Export.

export interface ExportRow {
  id: string;
  uri: string;
  subjects: string;
  strand: string;
  sub_strand: string;
  key_stages: string;
  years: string;
  statutory_status: string;
  pupil_tier: string;
  stem: string;
  connector: string;
  statement: string;
  sub_statements: string;
  examples: string;
  guidance: string;
}

export function exportRows(ds: Dataset, statements: Statement[]): ExportRow[] {
  const strands = strandById(ds);
  const subs = subStrandById(ds);
  const name = <T extends { id: string; name: string }>(list: T[]) => new Map(list.map((x) => [x.id, x.name]));
  const subjects = name(ds.subjects);
  const ks = name(ds.keyStages);
  const years = name(ds.years);
  const statuses = name(ds.statuses);
  const tiers = name(ds.tiers);
  return statements.map((st) => {
    const strand = strands.get(st.strand);
    const sub = st.subStrand ? subs.get(st.subStrand) : undefined;
    return {
      id: st.id,
      uri: URI_BASE + st.id,
      subjects: (strand?.subjects ?? []).map((s) => subjects.get(s) ?? s).join('; '),
      strand: strand?.name ?? '',
      sub_strand: sub?.name ?? '',
      key_stages: st.ks.map((k) => ks.get(k) ?? k).join('; '),
      years: (st.years ?? []).map((y) => years.get(y) ?? y).join('; '),
      statutory_status: statuses.get(st.status) ?? st.status,
      pupil_tier: tiers.get(st.tier) ?? st.tier,
      stem: sub?.stem ?? strand?.stem ?? '',
      connector: st.connector ?? '',
      statement: st.text,
      sub_statements: (st.subs ?? []).map((s) => s.text).join(' | '),
      examples: [...(st.examples ?? []), ...(st.subs ?? []).flatMap((s) => s.examples ?? [])].map((e) => e.text).join(' | '),
      guidance: [...(st.guidance ?? []), ...(st.subs ?? []).flatMap((s) => s.guidance ?? [])].join(' | '),
    };
  });
}

/** RFC 4180 CSV. Cells that a spreadsheet would run as a formula are
 *  prefixed with an apostrophe. */
export function toCsv(rows: ExportRow[]): string {
  if (rows.length === 0) return '';
  const cols = Object.keys(rows[0]) as (keyof ExportRow)[];
  const cell = (v: string) => {
    const safe = /^[=+\-@\t\r]/.test(v) ? `'${v}` : v;
    return /[",\n\r]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
  };
  return [cols.join(','), ...rows.map((r) => cols.map((c) => cell(r[c])).join(','))].join('\r\n') + '\r\n';
}
