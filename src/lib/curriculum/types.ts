// The shape of nc-2028.json, written by scripts/curriculum/build-dataset.mjs
// from the pinned release of Oak National Academy's draft national curriculum
// dataset. Optional fields are omitted from the file when empty.

export type KeyStageId = 'ks1' | 'ks2' | 'ks3' | 'ks4';
export type YearId = `y${number}`;
export type StatusId = 'stat' | 'stat-draft' | 'non' | 'non-draft';
export type TierId = 'all' | 'higher';
export type StatementType = 'phoneme' | 'word_list';
export type Lang = 'fr' | 'es' | 'de';

export interface Release {
  title: string;
  tag: string;
  version: string;
  published: string;
  asset: string;
  sha256: string;
  repo: string;
  releaseUrl: string;
  prototype: string;
  publisher: string;
  licence: string;
  licenceUrl: string;
  attribution: string;
  counts: {
    subjects: number;
    strands: number;
    subStrands: number;
    statements: number;
    subStatements: number;
    examples: number;
    guidance: number;
    glossaryTerms: number;
    aims: number;
  };
}

export interface KeyStage {
  id: KeyStageId;
  name: string;
  description: string;
  ages: [number, number];
}

export interface Year {
  id: YearId;
  name: string;
  ks: KeyStageId;
  ages: [number, number];
}

export interface Status {
  id: StatusId;
  name: string;
  description: string;
  statutory: boolean;
}

export interface Tier {
  id: TierId;
  name: string;
  description: string;
}

export interface Example {
  text: string;
  lang?: Lang;
}

export interface GlossaryTerm {
  id: string;
  term: string;
  description: string;
  examples?: Example[];
}

export interface Subject {
  id: string;
  uri: string;
  name: string;
  group: string;
  discipline: string;
  status: StatusId;
  rationale?: string;
  tools?: string;
  aims?: string[];
  keyStages?: { ks: KeyStageId; summary?: string }[];
  practice?: {
    name: string;
    description: string;
    note?: string;
    practices: { name: string; statements: { name: string; description?: string }[] }[];
  };
  glossary?: GlossaryTerm[];
}

export interface Strand {
  id: string;
  name: string;
  description?: string;
  stem?: string;
  status: StatusId;
  subjects: string[];
  subStrands?: string[];
}

export interface SubStrand {
  id: string;
  strand: string;
  name: string;
  description?: string;
  stem?: string;
  status: StatusId;
}

export interface SubStatement {
  text: string;
  connector?: string;
  type?: 'word_list_item';
  /** Present only where it differs from the parent statement. */
  tier?: TierId;
  status?: StatusId;
  translations?: Partial<Record<Lang, string>>;
  examples?: Example[];
  guidance?: string[];
}

export interface Statement {
  id: string;
  text: string;
  connector?: string;
  type?: StatementType;
  tier: TierId;
  status: StatusId;
  strand: string;
  subStrand?: string;
  ks: KeyStageId[];
  years?: YearId[];
  graphemes?: Partial<Record<Lang, string>>;
  selection?: string;
  subs?: SubStatement[];
  examples?: Example[];
  guidance?: string[];
}

export interface Dataset {
  release: Release;
  keyStages: KeyStage[];
  years: Year[];
  statuses: Status[];
  tiers: Tier[];
  selectionGuidance: { name: string; description: string; status: StatusId }[];
  subjects: Subject[];
  strands: Strand[];
  subStrands: SubStrand[];
  statements: Statement[];
}

// ——— What the explorer pages are sent (see view.server.ts).

export interface StatementRow {
  id: string;
  text: string;
  connector?: string;
  type?: StatementType;
  tier: TierId;
  statutory: boolean;
  ks: KeyStageId[];
  years?: YearId[];
  subs: string[];
  examples: number;
  guidance: number;
}

export interface GroupView {
  key: string;
  subject: string | null;
  strand: { id: string; name: string };
  subStrand: { id: string; name: string } | null;
  stem: string | null;
  statements: StatementRow[];
}
