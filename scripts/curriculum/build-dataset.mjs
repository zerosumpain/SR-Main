#!/usr/bin/env node
// Build the national curriculum explorer's data from ONE pinned release.
//
//   node scripts/curriculum/build-dataset.mjs            # download, verify, write
//   node scripts/curriculum/build-dataset.mjs --check    # rebuild and fail if the
//                                                       # committed file differs
//
// Source: Oak National Academy's machine-readable copy of the DRAFT national
// curriculum in England (2028), published with DfE on 2026-11-30 under the Open
// Government Licence v3.0 (github.com/oaknational/national-curriculum-dataset).
// There is no API: the release's SQLite asset is read here with node:sqlite and
// turned into one JSON file that the site imports, so the page needs no table,
// no grant and no network call at request time.
//
// Moving to a new release is a deliberate act: change TAG and SHA256 together.
// The checksum is the one the release publishes in checksums-sha256.txt, and the
// download is refused unless both agree.
//
// The dataset records no reading order for content statements (the source
// Turtle and the SQLite are both alphabetical), so the JSON keeps them A-Z and
// the page orders them by key stage, then year, then text.

import { createHash } from 'node:crypto';
import { mkdtempSync, readFileSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { DatabaseSync } from 'node:sqlite';

const REPO = 'oaknational/national-curriculum-dataset';
const TAG = 'natcurric-2028/v0.1.0';
const ASSET = 'national-curriculum-2028.sqlite';
const SHA256 = '286f9261b0c73259c902d6cba7934c79f37cdd6d4af3aaf8af877b2cd134b2e1';
const PUBLISHED = '2026-11-30';

const here = dirname(fileURLToPath(import.meta.url));
const OUT = join(here, '../../src/lib/curriculum/nc-2028.json');
const check = process.argv.includes('--check');

const base = `https://github.com/${REPO}/releases/download/${encodeURIComponent(TAG).replace('%2F', '/')}`;

async function download(name) {
  const res = await fetch(`${base}/${name}`, { redirect: 'follow' });
  if (!res.ok) throw new Error(`GET ${name}: HTTP ${res.status}`);
  return Buffer.from(await res.arrayBuffer());
}

const sha = (buf) => createHash('sha256').update(buf).digest('hex');

const [bytes, sums] = await Promise.all([download(ASSET), download('checksums-sha256.txt')]);
const published = sums
  .toString('utf8')
  .split('\n')
  .map((l) => l.trim().split(/\s+/))
  .find(([, file]) => file === ASSET)?.[0];
const actual = sha(bytes);
if (actual !== SHA256 || published !== SHA256) {
  throw new Error(`checksum mismatch for ${ASSET}: pinned ${SHA256}, release lists ${published}, downloaded ${actual}`);
}

const dir = mkdtempSync(join(tmpdir(), 'nc-'));
const file = join(dir, ASSET);
writeFileSync(file, bytes);
const db = new DatabaseSync(file, { readOnly: true });
const all = (sql, ...args) => db.prepare(sql).all(...args);

/** The last path segment of a nationalcurriculum.uk IRI: the dataset's own id. */
const tail = (uri) => uri.slice(uri.lastIndexOf('/') + 1);
/** Drop nulls and empty strings so the committed file stays small. */
const clean = (o) => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== null && v !== undefined && v !== '' && !(Array.isArray(v) && v.length === 0)));
const text = (s) => (s ?? '').replace(/\r\n/g, '\n').trim();

// ——— Lookups. Short ids so a statement row stays a few dozen bytes.
const ksId = (name) => 'ks' + name.replace(/\D/g, '');
const yearId = (name) => 'y' + name.replace(/\D/g, '');

const keyStages = all('select id, name, description, lower_age_boundary lo, upper_age_boundary hi from key_stage order by lo').map((k) => ({
  id: ksId(k.name),
  name: k.name,
  description: text(k.description),
  ages: [k.lo, k.hi],
}));
const ksById = new Map(all('select id, name from key_stage').map((k) => [k.id, ksId(k.name)]));

const years = all('select y.id, y.name, y.key_stage_id ks, y.lower_age_boundary lo, y.upper_age_boundary hi from year_group y')
  .map((y) => ({ id: yearId(y.name), name: y.name, ks: ksById.get(y.ks), n: Number(y.name.replace(/\D/g, '')), ages: [y.lo, y.hi] }))
  .sort((a, b) => a.n - b.n)
  .map(({ n, ...y }) => y);
const yearById = new Map(all('select id, name from year_group').map((y) => [y.id, yearId(y.name)]));

// Statutory status: the draft uses only the two "Draft …" values, but the
// vocabulary carries four. Keep them all, keyed by a stable short id.
const statusKey = (name) => (/non-statutory/i.test(name) ? 'non' : 'stat') + (/^draft/i.test(name) ? '-draft' : '');
const statuses = all('select id, name, description from statutory_status').map((s) => ({
  id: statusKey(s.name),
  name: s.name,
  description: text(s.description),
  statutory: !/non-statutory/i.test(s.name),
}));
const statusById = new Map(all('select id, name from statutory_status').map((s) => [s.id, statusKey(s.name)]));

const tierKey = (name) => (/higher-attaining/i.test(name) ? 'higher' : 'all');
const tiers = all('select id, name, description from pupil_tier').map((t) => ({ id: tierKey(t.name), name: t.name, description: text(t.description) }));
const tierById = new Map(all('select id, name from pupil_tier').map((t) => [t.id, tierKey(t.name)]));

const guidanceById = new Map(
  all('select id, name, description, statutory_status_id s from content_selection_guidance').map((g) => [g.id, { name: g.name, description: text(g.description), status: statusById.get(g.s) }]),
);

// ——— Subjects, with what belongs to the subject as a whole.
const subjectSlug = (uri) => tail(uri).replace(/^subject-/, '');
const subjectRows = all(
  `select s.id, s.uri, s.name, s.subject_rationale r, s.technological_tools_and_data_sets t, s.statutory_status_id st,
          g.name grp, d.name discipline
     from subject s join subject_group g on g.id = s.subject_group_id join discipline d on d.id = g.discipline_id
    order by s.name`,
);
const subjectById = new Map(subjectRows.map((s) => [s.id, subjectSlug(s.uri)]));

const aimsBySubject = Map.groupBy(all('select subject_id s, name, statutory_status_id st from aim order by aim_position'), (a) => a.s);
const practiceGroups = new Map(all('select id, subject_id s, name, description, note from subject_practice_group').map((g) => [g.s, g]));
const practices = Map.groupBy(all('select id, name, subject_practice_group_id g from subject_practice order by subject_practice_position'), (p) => p.g);
const practiceStatements = Map.groupBy(
  all('select name, description, subject_practice_id p from subject_practice_statement order by subject_practice_statement_position'),
  (s) => s.p,
);
const glossaries = new Map(all('select id, subject_id s from glossary').map((g) => [g.s, g.id]));
const termRows = all('select id, uri, name, description, glossary_id g from glossary_term order by name collate nocase');
const termsByGlossary = Map.groupBy(termRows, (t) => t.g);
const examplesFor = (col, id) =>
  all(`select description, language from example where ${col} = ? order by example_position`, id).map((e) => clean({ text: text(e.description), lang: e.language === 'en' ? null : e.language }));

const schemes = all('select id, subject_id s, key_stage_id k, name, description from scheme');
const schemesBySubject = Map.groupBy(schemes, (s) => s.s);

const subjects = subjectRows.map((s) => {
  const pg = practiceGroups.get(s.id);
  const glossary = glossaries.has(s.id)
    ? termsByGlossary.get(glossaries.get(s.id)).map((t) => clean({ id: tail(t.uri), term: t.name, description: text(t.description), examples: examplesFor('glossary_term_id', t.id) }))
    : [];
  return clean({
    id: subjectSlug(s.uri),
    uri: s.uri,
    name: s.name,
    group: s.grp,
    discipline: s.discipline,
    status: statusById.get(s.st),
    rationale: text(s.r),
    tools: text(s.t),
    aims: (aimsBySubject.get(s.id) ?? []).map((a) => text(a.name)),
    keyStages: (schemesBySubject.get(s.id) ?? [])
      .map((sc) => clean({ ks: ksById.get(sc.k), summary: text(sc.description) }))
      .sort((a, b) => a.ks.localeCompare(b.ks)),
    practice: pg
      ? clean({
          name: pg.name,
          description: text(pg.description),
          note: text(pg.note),
          practices: (practices.get(pg.id) ?? []).map((p) => ({
            name: p.name,
            statements: (practiceStatements.get(p.id) ?? []).map((ps) => clean({ name: ps.name, description: text(ps.description) })),
          })),
        })
      : null,
    glossary,
  });
});

// ——— Strands and sub-strands. A strand can serve more than one subject
// (subject_strand has 65 rows for 63 strands), so it lists its subjects.
const strandSubjects = Map.groupBy(all('select subject_id s, strand_id t from subject_strand'), (r) => r.t);
const strandRows = all('select id, uri, name, description, descriptor_stem stem, statutory_status_id st from strand order by name');
const strandById = new Map(strandRows.map((t) => [t.id, tail(t.uri)]));
const subStrandRows = all('select id, uri, name, description, descriptor_stem stem, statutory_status_id st, strand_id t from sub_strand order by name');
const subStrandById = new Map(subStrandRows.map((s) => [s.id, tail(s.uri)]));
const subStrandsByStrand = Map.groupBy(subStrandRows, (s) => s.t);

const strands = strandRows.map((t) =>
  clean({
    id: tail(t.uri),
    name: t.name,
    description: text(t.description),
    stem: text(t.stem),
    status: statusById.get(t.st),
    subjects: (strandSubjects.get(t.id) ?? []).map((r) => subjectById.get(r.s)).sort(),
    subStrands: (subStrandsByStrand.get(t.id) ?? []).map((s) => tail(s.uri)),
  }),
);
const subStrands = subStrandRows.map((s) =>
  clean({ id: tail(s.uri), strand: strandById.get(s.t), name: s.name, description: text(s.description), stem: text(s.stem), status: statusById.get(s.st) }),
);

// ——— Where each statement is taught: its content groups' schemes (key stage)
// and year groups. Every statement is in at least one group.
const groupKs = Map.groupBy(
  all('select cs.content_group_id g, sc.key_stage_id k from content_group_scheme cs join scheme sc on sc.id = cs.scheme_id'),
  (r) => r.g,
);
const groupYears = Map.groupBy(all('select content_group_id g, year_group_id y from content_group_year_group'), (r) => r.g);
const statementGroups = Map.groupBy(all('select content_group_id g, content_descriptor_id d from content_group_content_descriptor'), (r) => r.d);

const ksOrder = new Map(keyStages.map((k, i) => [k.id, i]));
const yearOrder = new Map(years.map((y, i) => [y.id, i]));
const uniqSorted = (xs, order) => [...new Set(xs)].sort((a, b) => order.get(a) - order.get(b));

const subsByStatement = Map.groupBy(
  all(
    `select id, uri, name, name_fr, name_es, name_de, type, descriptor_connector c, pupil_tier_id t, statutory_status_id st, content_descriptor_id d
       from sub_content_descriptor order by id`,
  ),
  (s) => s.d,
);
const guidanceFor = (col, id) => all(`select description from supporting_guidance where ${col} = ? order by guidance_position`, id).map((g) => text(g.description));

const statementRows = all(
  `select id, uri, name, type, descriptor_connector c, content_selection_guidance_id csg, pupil_tier_id t, statutory_status_id st,
          strand_id, sub_strand_id, graphemes_fr fr, graphemes_es es, graphemes_de de
     from content_descriptor order by name collate nocase, id`,
);

const statements = statementRows.map((d) => {
  const groups = (statementGroups.get(d.id) ?? []).map((r) => r.g);
  if (groups.length === 0) throw new Error(`statement ${d.uri} is in no content group`);
  const ks = uniqSorted(groups.flatMap((g) => (groupKs.get(g) ?? []).map((r) => ksById.get(r.k))), ksOrder);
  const yrs = uniqSorted(groups.flatMap((g) => (groupYears.get(g) ?? []).map((r) => yearById.get(r.y))), yearOrder);
  const subStrand = d.sub_strand_id ? subStrandById.get(d.sub_strand_id) : null;
  const strand = d.strand_id ? strandById.get(d.strand_id) : subStrands.find((s) => s.id === subStrand).strand;
  return clean({
    id: tail(d.uri),
    text: text(d.name),
    connector: d.c,
    type: d.type === 'content_descriptor' ? null : d.type,
    tier: tierById.get(d.t),
    status: statusById.get(d.st),
    strand,
    subStrand,
    ks,
    years: yrs,
    graphemes: d.fr || d.es || d.de ? clean({ fr: d.fr, es: d.es, de: d.de }) : null,
    selection: d.csg ? guidanceById.get(d.csg).name : null,
    subs: (subsByStatement.get(d.id) ?? []).map((s) =>
      clean({
        text: text(s.name),
        connector: s.c,
        type: s.type === 'sub_content_descriptor' ? null : s.type,
        tier: tierById.get(s.t) === 'all' ? null : tierById.get(s.t),
        status: statusById.get(s.st) === statusById.get(d.st) ? null : statusById.get(s.st),
        translations: s.name_fr || s.name_es || s.name_de ? clean({ fr: s.name_fr, es: s.name_es, de: s.name_de }) : null,
        examples: examplesFor('sub_content_descriptor_id', s.id),
        guidance: guidanceFor('sub_content_descriptor_id', s.id),
      }),
    ),
    examples: examplesFor('content_descriptor_id', d.id),
    guidance: guidanceFor('content_descriptor_id', d.id),
  });
});

const selectionGuidance = [...guidanceById.values()];

const count = (t) => db.prepare(`select count(*) n from ${t}`).get().n;
const dataset = {
  release: {
    title: 'Draft national curriculum in England (2028): machine-readable dataset',
    tag: TAG,
    version: TAG.split('/v')[1],
    published: PUBLISHED,
    asset: ASSET,
    sha256: SHA256,
    repo: `https://github.com/${REPO}`,
    releaseUrl: `https://github.com/${REPO}/releases/tag/${encodeURIComponent(TAG)}`,
    prototype: 'https://nationalcurriculum.uk',
    publisher: 'Oak National Academy, with the Department for Education',
    licence: 'Open Government Licence v3.0',
    licenceUrl: 'https://www.nationalarchives.gov.uk/doc/open-government-licence/version/3/',
    attribution: 'Contains public sector information licensed under the Open Government Licence v3.0.',
    counts: {
      subjects: count('subject'),
      strands: count('strand'),
      subStrands: count('sub_strand'),
      statements: count('content_descriptor'),
      subStatements: count('sub_content_descriptor'),
      examples: count('example'),
      guidance: count('supporting_guidance'),
      glossaryTerms: count('glossary_term'),
      aims: count('aim'),
    },
  },
  keyStages,
  years,
  statuses,
  tiers,
  selectionGuidance,
  subjects,
  strands,
  subStrands,
  statements,
};

db.close();
rmSync(dir, { recursive: true, force: true });

const json = JSON.stringify(dataset) + '\n';
if (check) {
  const committed = readFileSync(OUT, 'utf8');
  if (committed !== json) {
    console.error(`${OUT} is out of date with ${TAG}: run node scripts/curriculum/build-dataset.mjs`);
    process.exit(1);
  }
  console.log(`${OUT} matches ${TAG}`);
} else {
  writeFileSync(OUT, json);
  console.log(`wrote ${OUT}: ${statements.length} statements, ${subjects.length} subjects, ${(json.length / 1024).toFixed(0)} KB`);
}
