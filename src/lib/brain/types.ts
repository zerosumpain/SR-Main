// src/lib/brain/types.ts
//
// The words jkai's own mind is described in: ambitions, plans, acts, runs, and
// the one view of them all that the Studio and the Factory are drawn from.
// PURE, and copied whole into SR-Jkai-Core (`src/lib/jkai/brain/types.ts`):
// change both together, adding fields, never changing one that is there.

/** The six stations of the factory, in the order things pass through them. */
export const STATIONS = ['sense', 'understand', 'think', 'decide', 'act', 'learn'] as const;
export type Station = (typeof STATIONS)[number];

// ── Ambitions ───────────────────────────────────────────────────────────────

export type AmbitionState = 'active' | 'resting' | 'met' | 'dropped';
/** Which ground its lane is drawn on. Given in turn, kept for life. */
export type Ground = 'orange' | 'petrol' | 'olive' | 'pale' | 'burnt';
export const GROUNDS: readonly Ground[] = ['orange', 'petrol', 'olive', 'pale', 'burnt'];
/** Few enough to think about properly on the allowance there is. */
export const MAX_ACTIVE = 5;

export interface AmbitionAsk {
  id: string;
  text: string;
  /** `him`: only he can say. `finding`: jkai is looking. `known`: answered. */
  state: 'him' | 'finding' | 'known';
  answer?: string;
  at: string;
}

/** Everything under his sentence. All of it is jkai's, and says so. */
export interface AmbitionUnder {
  /** What he is really after, and what rules an answer out. */
  wants?: string;
  limits?: string;
  /** The question with nothing of his in it: all a search or a research run is ever given. */
  outside?: string;
  /** How it will be known. `judged` is only ever settled by him. */
  measure?: {
    kind: 'series' | 'money' | 'date' | 'judged';
    words: string;
    series?: string;
    target?: number;
    by?: string;
    /** Read by code from his own record, never by a model. */
    latest?: { value: number; at: string };
    start?: { value: number; at: string };
    /** A lower figure is the better one (a resting heart rate, a price). */
    lower?: boolean;
    /** When jkai thinks it could be reached, and what that rests on. Moves as the figures do. */
    soonest?: { by: string; why: string };
  };
  /** Where it stands, in two or three sentences, and what that said before. */
  now?: string;
  before?: string;
  asks?: AmbitionAsk[];
  /** Which of his things bear on it (`REACH_AREAS` ids). */
  areas?: string[];
  /** Looks in a row that told him something he left alone. */
  ignored?: number;
}

/** Something jkai may do for this ambition without asking. Always undoable, always bounded. */
export interface Standing {
  id: string;
  /** In his words' register: "Change my own diary". */
  label: string;
  tool: string;
  limits: Limits;
  on: boolean;
  /** Most times in a day. */
  perDay: number;
  /** Taken back this many times lately. Two turns it off. */
  undone?: number;
}

export interface AmbitionView {
  id: string;
  /** His sentence, letter for letter. Nothing jkai does may change it. */
  words: string;
  state: AmbitionState;
  ground: Ground;
  under: AmbitionUnder;
  may: Standing[];
  /** "Working now", "Next look tonight", "Needs your yes". */
  line: string;
  saidAt: string;
  lastLookAt: string | null;
  nextLookAt: string | null;
}

/** One thing it did, for the list of them (`GET /api/brain/acts`). */
export interface ActLine {
  id: number;
  at: string;
  /** "Put Piano practice in the diary". */
  text: string;
  /** What was seen afterwards. */
  proof: string | null;
  href: string | null;
  plan: { id: string; title: string } | null;
  ambitionId: string | null;
  /** Whether it can still be taken back, and whether it has been. */
  undo: boolean;
  undone: boolean;
}

export interface AmbitionLog {
  at: string;
  kind: 'said' | 'look' | 'found' | 'act' | 'answer' | 'measure' | 'state';
  text: string;
  href?: string;
  /** An act that can still be taken back. */
  undo?: number;
}

/** A workflow made for an ambition. */
export interface FlowView {
  id: string;
  title: string;
  on: boolean;
  /** "Every day at 08:00". */
  when: string;
  next: string | null;
  lastAt: string | null;
  /** Whether its last run went wrong. */
  wrong: boolean;
  href: string;
}

/** One ambition whole, for its own page. */
export interface AmbitionPage {
  ambition: AmbitionView;
  /** Newest first. */
  log: AmbitionLog[];
  /** Open ones first, then the last few that ended. */
  plans: PlanView[];
  runs: RunView[];
  next: NextView[];
  /** What it has found that bears on this. */
  notes: Array<{ id: string; title: string; at: string; href: string }>;
  /** What runs by itself for this. */
  flows: FlowView[];
}

// ── Plans ───────────────────────────────────────────────────────────────────

/** John's own list of what is always asked, plus publishing, which cannot be unread. */
export type Serious = 'message' | 'spend' | 'delete' | 'publish' | 'unlock';
export type PlanState = 'offered' | 'running' | 'waiting' | 'done' | 'stopped' | 'failed' | 'declined';
export type StepKind = 'read' | 'think' | 'research' | 'act' | 'ask' | 'wait';
/** `unsure`: it may have happened. Shown to him, and never tried again. */
export type StepState = 'todo' | 'running' | 'waiting' | 'done' | 'skipped' | 'failed' | 'unsure';

/** Tight limits on a bounded step: every argument must be named here, and match. */
export type Limits = Record<string, { is?: string | number | boolean; in?: Array<string | number>; max?: number; starts?: string; any?: true }>;

export interface StepView {
  id: string;
  seq: number;
  kind: StepKind;
  title: string;
  detail: string | null;
  state: StepState;
  serious: Serious | null;
  /** The exact words, person, sum or file, for a serious step. */
  exact: Array<{ label: string; value: string }>;
  /** What was seen in the world afterwards: "I read the entry back". */
  proof: string | null;
  runAfter: string | null;
  endedAt: string | null;
  /** The act it made, when that can still be taken back. */
  undo: number | null;
}

export interface PlanView {
  id: string;
  ambitionId: string | null;
  /** The act itself, as a sentence: "Swap your SIM for a cheaper one." */
  title: string;
  /** One line. */
  why: string;
  state: PlanState;
  steps: StepView[];
  /** What was checked, and what it touches: the detail underneath. */
  checked: string[];
  touches: string[];
  /** Sent back with an answer: a yes to something since changed is refused. */
  version: string;
  /** He signs this one with Face ID on the phone. */
  faceId: boolean;
  /** What it cannot go on without, when it has stopped for him: the words of one step, or a question. */
  asks: { step: string; text: string; kind: 'yes' | 'words' } | null;
  offeredAt: string;
  /** "thread:…", "note:…", where it can be talked about. */
  thread: string | null;
  note: string | null;
}

// ── Notes, and Sunday's round-up ─────────────────────────────────────────────

/** What he can press on a note. `do` is the one press that does what it suggests. */
/** `allow` takes a `never` back: notes of that kind may come again. */
export type NoteOp = 'do' | 'undo' | 'useful' | 'no' | 'never' | 'allow';

/** One thing it noticed, for its own page. */
export interface NotePage {
  id: string;
  title: string;
  at: string;
  ambition: { id: string; words: string } | null;
  /** What it says, in plain paragraphs, and the step it suggests. */
  text: string;
  next: string | null;
  /** The last day it matters, and why it is probably past it. */
  until: string | null;
  stale: string | null;
  /** What it rests on, in words. */
  sources: Array<{ text: string; href: string | null }>;
  /** What its own second look made of it. */
  check: string | null;
  /** Where the longer thinking has got to, and the thread it is in. */
  thinking: { state: 'going' | 'ready' | 'left'; text: string; href: string | null } | null;
  /** The one press that does it. `done` is what it did. */
  press: { label: string; what: string; done: string | null; undo: boolean } | null;
  verdict: 'useful' | 'no' | 'never' | null;
  /** A question to put to jkai about it, for the chat. */
  ask: string;
  /** Older ones on the same subject it took the place of. */
  replaces: Array<{ id: string; title: string }>;
}

/** Sunday's round-up, as it was put together. */
export interface RoundUpPage {
  /** Null when there has not been one yet. */
  at: string | null;
  ambitions: Array<{ id: string; words: string; lines: string[]; notes: Array<{ id: string; title: string }> }>;
  plans: string[];
  best: Array<{ id: string; title: string }>;
  more: number;
  /** Those others. Fewer than `more` when there are a great many. */
  rest: Array<{ id: string; title: string }>;
  /** How many came from his mail, and wait in the Mail room. */
  mail: number;
  site: string[];
  /** What is being kept for the next one, newest first. */
  held: Array<{ id: string; title: string }>;
}

// ── Runs, and the factory ───────────────────────────────────────────────────

export type RunState = 'running' | 'waiting' | 'done' | 'failed' | 'stopped';

/** One piece of work, from when it began. A block on the sequence. */
export interface RunView {
  id: string;
  process: string;
  station: Station;
  ambitionId: string | null;
  planId: string | null;
  state: RunState;
  /** Few words, for a block: "Comparing three offers". */
  title: string;
  /** What it is on now, or what came of it. */
  detail: string | null;
  step: [number, number] | null;
  startedAt: string;
  endedAt: string | null;
  /** Nothing came of it. Drawn small. */
  nothing: boolean;
  href: string | null;
  /** Why it failed or stopped, in words, when that is known. */
  why?: string | null;
}

/** Something due: a look, a step, a watch. */
export interface NextView {
  id: string;
  ambitionId: string | null;
  title: string;
  detail: string | null;
  at: string | null;
  /** Holding for him, for an event, or only for the time. */
  waits: 'him' | 'event' | 'time';
  planId: string | null;
}

export interface ProcessView {
  id: string;
  station: Station;
  /** Plain words: "Mail and files". */
  label: string;
  what: string;
  state: 'working' | 'waiting' | 'idle' | 'stuck' | 'off';
  now: string | null;
  last: string | null;
  next: string | null;
  today: { runs: number; made: number; failed: number };
  stuck: { why: string; since: string | null; act: 'resume' | 'retry' | 'talk'; href: string | null } | null;
}

export interface BrainView {
  at: string;
  hold: { on: boolean; at: string | null };
  /** Part of the week's thinking still to spend, 0 to 100. Null when it cannot be told. */
  left: number | null;
  /** One honest sentence. */
  headline: string;
  /** Done since he last looked, on now, held for Sunday. */
  lines: Array<{ label: string; text: string; href?: string }>;
  ambitions: AmbitionView[];
  /** Offered and waiting for his yes, best first. */
  plans: PlanView[];
  /** Three days back, and what is running. */
  runs: RunView[];
  next: NextView[];
  factory: { headline: string; counts: Record<Station, number>; outs: Record<Station, string>; processes: ProcessView[] } | null;
  /** What it has noticed he keeps asking about, as a nudge to say an ambition. Evidence, never a sentence for him. */
  noticed: Array<{ text: string; href: string | null }>;
}
export const BRAIN_SECTIONS = ['hold', 'left', 'ambitions', 'plans', 'runs', 'next', 'factory', 'noticed'] as const;
export type BrainSection = (typeof BRAIN_SECTIONS)[number];
