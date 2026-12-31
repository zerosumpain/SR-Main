/** The words the research engine, its pages, jkai and the phone share. No server imports: a page may use this file. */

export const RESEARCH_KINDS = [
  'knowledge', 'code', 'creative', 'decision', 'evidence', 'policy', 'organisation', 'learning',
] as const;
export type ResearchKind = (typeof RESEARCH_KINDS)[number];

export type ResearchMode = 'once' | 'standing';

/**
 * Where a run on the step engine is.
 *
 * `resting` is a standing run between rounds: alive, spending nothing. `partial`
 * is finished with something missing, and `error_message` says what.
 */
export type RunStatus = 'draft' | 'working' | 'resting' | 'paused' | 'complete' | 'partial' | 'failed' | 'cancelled';
export const LIVE_STATUSES: readonly RunStatus[] = ['draft', 'working', 'resting', 'paused'];

/** In order. A step waits for every unfinished step of its run with a lower `ord` (see `ordFor`). */
export const STEP_KINDS = ['plan', 'look', 'read', 'extract', 'compare', 'challenge', 'write', 'connect', 'settle', 'check-page', 'make', 'check-claim'] as const;
export type StepKind = (typeof STEP_KINDS)[number];

/** Looking, reading and extracting flow together; everything else waits for the stage before it. */
const STAGE: Record<StepKind, number | null> = {
  plan: 0, look: 10, read: 10, extract: 10, compare: 20, challenge: 30, write: 40, connect: 50, settle: 60,
  // These belong to no round: they run whenever they are due.
  'check-page': null, make: null, 'check-claim': null,
};
export function ordFor(kind: StepKind, round: number): number | null {
  const stage = STAGE[kind];
  return stage === null ? null : round * 100 + stage;
}

export interface ResearchLimits {
  paidPerRun: number;
  paidPerDay: number;
  modelCallsPerRun: number;
  modelCallsPerDay: number;
  maxDocuments: number;
  maxRounds: number;
}
export const DEFAULT_LIMITS: Record<ResearchMode, ResearchLimits> = {
  once: { paidPerRun: 10, paidPerDay: 10, modelCallsPerRun: 160, modelCallsPerDay: 160, maxDocuments: 40, maxRounds: 3 },
  standing: { paidPerRun: 60, paidPerDay: 3, modelCallsPerRun: 1500, modelCallsPerDay: 60, maxDocuments: 300, maxRounds: 200 },
};

/** How well a finding stands. `agreed` needs two sources with different publishers. */
export type Standing = 'agreed' | 'single' | 'disputed' | 'contradicted';

export type Verdict = 'supported' | 'disputed' | 'contradicted' | 'not-found';
export interface CheckEvidence {
  url: string;
  title: string;
  publisher: string | null;
  stance: 'supports' | 'contradicts';
  /** Words really on the page, checked by code. */
  quote: string;
}

/** One thing a source adapter found. Nothing here has been read yet. */
export interface Candidate {
  url: string;
  title: string;
  publisher?: string;
  author?: string;
  publishedAt?: string;
  kind?: 'page' | 'pdf' | 'paper' | 'repo' | 'data' | 'file';
  /** The source's own summary, when its terms let us keep it (an abstract, an open-licence extract). */
  summary?: string;
  licence?: string;
}

/**
 * The report of a run on the step engine. It sits in `research_session.report`
 * and keeps `executive_summary`, which older readers (jkai, news, the site
 * search) look for.
 */
export interface StepReport {
  engine: 'steps';
  round: number;
  writtenAt: string;
  /** Two or three sentences: the answer. Plain text, no citations. */
  executive_summary: string;
  /** Markdown with [n] citations, n being `source.number`. A statement about the world that cites nothing ends "(no source)"; so in `sections`. */
  answer: string;
  /** The recipe's own sections, in its order. */
  sections: Array<{ key: string; title: string; markdown: string }>;
  /** Recipe-specific tables, such as options against criteria. */
  tables?: Array<{ title: string; columns: string[]; rows: string[][] }>;
  disputes: Array<{ headline: string; factIds: string[] }>;
  open_questions: string[];
  /** What would change the answer. */
  would_change: string[];
  /** Statements that need a source, and how many carry a citation that resolves, measured by code. */
  cited: { sentences: number; cited: number };
}

export const ARTEFACT_KINDS = ['report-docx', 'report-md', 'microsite', 'chart', 'timeline', 'network', 'drawing', 'casebook', 'audio', 'draft'] as const;
export type ArtefactKind = (typeof ARTEFACT_KINDS)[number];
export interface ArtefactRequest {
  kind: ArtefactKind;
  sessionIds: string[];
  factIds?: string[];
  title?: string;
  /** What it is for, in the owner's words. */
  need?: string;
  audience?: string;
  /** Kind-specific choices: a microsite template, a casebook cap in dollars, a draft's form and length. */
  options?: Record<string, string | number | boolean>;
}
export type ArtefactContent =
  | { type: 'html'; html: string }
  | { type: 'svg'; svg: string; alt: string }
  /** `unsupported` is what is shown; `uncited` the part of it that code found when the draft was put together. */
  | { type: 'markdown'; markdown: string; unsupported?: string[]; uncited?: string[] }
  | { type: 'chapters'; chapters: Array<{ title: string; text: string }> };
