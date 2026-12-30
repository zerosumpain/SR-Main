// src/lib/daydream/looks.ts
//
// The record of one look: what was on the table, what each thing scored, what
// was read to check it, and what came of it. PURE and client-safe.
//
// Kept in the run's own pulse (`details.look`, fourteen days) by the activities
// that look, and drawn by /jkai/daydreams/working. Items are kept by id: their
// words are read from the backlog when the page is, so an email that is gone is
// gone from here too.

import type { Part, Points } from './rank';

export interface Step {
  tool: string;
  /** What it asked for, short. */
  asked: string;
  failed: boolean;
}

/** `held`: a note was written about it, and the second look knocked it down. */
export type Came = 'note' | 'held' | 'passed' | 'unread';

export const CAME_WORDS: Record<Came, string> = { note: 'Kept', held: 'Knocked down', passed: 'Passed over', unread: 'Not looked at' };

/** One note, argued with before he saw it (`second-look.ts`). */
export interface NoteCheck {
  id: string;
  title: string;
  went: 'tell' | 'page' | 'held';
  verdict: 'holds' | 'wrong' | 'unclear' | null;
  matters: 'yes' | 'no' | 'unsure' | null;
  why: string;
  doubts: Array<{ doubt: string; finding: string; survives: boolean }>;
  /** Whole emails it was given to read. */
  opened: number;
}

export interface LookItem {
  id: string;
  score: number;
  points: Points;
  older: boolean;
  /** Older ones on the same matter, which it spoke for. */
  more?: number;
  came: Came;
  /** The note it went into. */
  noteId?: string;
  /** Why it was passed over, as the model put it. */
  why?: string;
}

/** One thing in a group, with what the chart needs to put it in time and place. */
export interface LookPart {
  stream: string;
  title: string;
  /** Labels, in words. */
  contexts?: string[];
  about?: string[];
  who?: string[];
  /** The day it is from: when an email came, or an entry is. */
  on?: string;
  /** Days it points at. */
  days?: string[];
  span?: { from: string; to: string };
  hours?: { from: string; to: string };
  /** Seen from home: kilometres, and degrees round from north. Where home is, is not said. */
  at?: { name: string; km: number; deg: number };
}

export interface JoinPoints {
  /** Time and place. Absent on looks from before it was scored. */
  near?: number;
  recent: number;
  date: number;
  ask: number;
  /** A person wrote one of them to him. Absent on looks from before it was scored. */
  you?: number;
  stake: number;
  /** How rare what they share is, and how many places it comes from. */
  fit: number;
  /** Only on a group that is about one of his ambitions. */
  ambition?: number;
}

export interface LookGroup {
  key: string;
  title: string;
  /** Why code put them together. */
  because: string[];
  parts: LookPart[];
  promise: number;
  /** What tied it together, in words, and how likely that makes it: 0 to 1. */
  ties?: string[];
  /** The bare codes of the same, and the parts of his life that met: what `lift.ts` counts. */
  basis?: { ties: string[]; contexts: string[] };
  relevance?: number;
  points: JoinPoints;
  came: Came;
  /** What it was judged to be worth, and what it had to reach. */
  worth?: number;
  bar?: number;
  stake?: string;
  why?: string;
}

export interface Look {
  kind: 'mail' | 'joined' | 'question';
  /** A `question` look only: what the clock asked, and the notes it led to. Nothing is ranked for it. */
  question?: { label: string; notes: number };
  /** How many were waiting when it began. */
  waiting: number;
  /** The best score that did not get a seat. */
  missed: number | null;
  items: LookItem[];
  groups: LookGroup[];
  steps: Step[];
  /** Notes it wrote that code threw out, each with why. */
  refused: string[];
  /** The second look at each note written. Absent on looks from before there was one. */
  checks?: NoteCheck[];
}

/** What is on the table this minute (`daydream.now`). */
export interface LookNow {
  at: string;
  kind: Look['kind'];
  items: Array<{ id: string; score: number; points?: Points; older?: boolean }>;
  groups: Array<{ title: string; score: number; points?: JoinPoints; parts?: LookGroup['parts']; because?: string[]; ties?: string[]; relevance?: number }>;
  /** What a `question` look is asking. */
  question?: string;
  steps: Step[];
  /** The note being argued with. */
  checking?: string;
}

/** A look that never said it had finished: the process went. */
export const LOOK_GONE_MS = 10 * 60_000;

/** For a run's one-line summary. */
export const checkWords = (checks: readonly NoteCheck[] | undefined): string[] => {
  const n = (w: NoteCheck['went']) => checks?.filter((c) => c.went === w).length ?? 0;
  return checks?.length ? [`second look: ${n('tell')} stood, ${n('page')} for the page, ${n('held')} knocked down`] : [];
};

const TOOL_WORDS: Record<string, string> = {
  diary: 'your diary', spend: 'your spending', backlog: 'the rest of your email', mail_facts: 'payments in your email', chat_threads: 'your chats with jkai', activities: 'your activities',
  health_hub: 'your health page', health_series: 'your health figures', health_timeline: 'your health timeline', correlate: 'whether two things move together', compare_days: 'one kind of day against another',
  household_patterns: 'the household’s patterns', whole_email: 'the whole email', memory_search: 'your memories', ha_find: 'your home’s devices', ha_query_state: 'your home as it is now', ha_get_history: 'your home’s history',
};
export const toolWords = (tool: string): string => TOOL_WORDS[tool] ?? tool.replace(/_/g, ' ');

/** Its words. A bare number ("14") tells a reader nothing. */
const short = (v: unknown): string => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, 60) : '');

export function stepOf(tool: string, args: unknown, failed: boolean): Step {
  const said = args && typeof args === 'object' ? Object.entries(args).flatMap(([k, v]) => (k === 'limit' || k === 'mode' || !short(v) ? [] : [short(v)])) : [];
  return { tool, asked: said.slice(0, 4).join(', ').slice(0, 140), failed };
}

export const PASSED_MAX = 160;

/** `"passed": [{"card":"C4","why":"…"}]`, by item. A card that was not an item, or a reason that is not one, is dropped. */
export function readPassed(parsed: unknown, itemOf: ReadonlyMap<string, string>): Record<string, string> {
  const raw = (parsed as { passed?: unknown } | null)?.passed;
  const out: Record<string, string> = {};
  for (const x of Array.isArray(raw) ? raw.slice(0, 40) : []) {
    const o = (x ?? {}) as Record<string, unknown>;
    const id = typeof o.card === 'string' ? itemOf.get(o.card.trim().replace(/^\[|\]$/g, '')) : undefined;
    const why = typeof o.why === 'string' ? o.why.replace(/\s+/g, ' ').trim() : '';
    if (id && why.length >= 3) out[id] = why.length > PASSED_MAX ? `${why.slice(0, PASSED_MAX - 1).trimEnd()}…` : why;
  }
  return out;
}

/** What a cycle is asked for, so that passing something over has a reason on it. */
export const PASSED_ASK =
  'Beside "notes", give "passed": [{"card":"C4","why":"..."}], one for every item card you did not write about: why not, to him, in at most fifteen plain words, from what is on the card ("Paid on 3 December, and nothing more is due"). He reads these to see how you chose.';

const isLook = (v: unknown): v is Look => !!v && typeof v === 'object' && ((v as Look).kind === 'mail' || (v as Look).kind === 'joined') && Array.isArray((v as Look).items) && Array.isArray((v as Look).groups);

const checksOf = (v: unknown): NoteCheck[] => (Array.isArray(v) ? (v as NoteCheck[]).filter((c) => !!c && typeof c.title === 'string' && Array.isArray(c.doubts)) : []);

/** A pulse's record, or null for one from before there were any. */
export function readLook(details: unknown): Look | null {
  const v = (details as { look?: unknown } | null)?.look;
  return isLook(v) ? { ...v, steps: Array.isArray(v.steps) ? v.steps : [], refused: Array.isArray(v.refused) ? v.refused.filter((x) => typeof x === 'string') : [], waiting: Number(v.waiting) || 0, checks: checksOf(v.checks), missed: typeof v.missed === 'number' ? v.missed : null } : null;
}

/**
 * The look behind one of the clock's questions, from that run's own record. Its
 * pulses have always said what was asked and what was written, so those from
 * before there were looks are read too.
 */
export function questionLook(details: unknown, label: (channel: string, outcome: string) => string): Look | null {
  const d = (details ?? {}) as Record<string, unknown>;
  if (typeof d.channel !== 'string' || typeof d.outcome !== 'string' || d.skipped) return null;
  const n = (d.notes ?? {}) as Record<string, unknown>;
  const checks = checksOf(d.checks);
  return {
    kind: 'question', waiting: 1, missed: null, items: [], groups: [],
    question: { label: label(d.channel, d.outcome), notes: (Number(n.created) || 0) + (Number(n.merged) || 0) + (Number(n.updated) || 0) - checks.filter((c) => c.went === 'held').length },
    checks,
    steps: Array.isArray(d.steps) ? (d.steps as Step[]) : [], refused: Array.isArray(d.rejected) ? d.rejected.filter((x): x is string => typeof x === 'string') : [],
  };
}

/** Days the back catalogue has left at the pace of the looks given, or null when that says nothing yet. */
export function daysLeft(left: number, looks: ReadonlyArray<{ at: string; look: Look }>, now: Date): number | null {
  const mail = looks.filter((l) => l.look.kind === 'mail');
  const done = mail.reduce((n, l) => n + l.look.items.filter((i) => i.older && i.came !== 'unread').length, 0);
  const first = Math.min(...mail.map((l) => Date.parse(l.at)));
  const days = (now.getTime() - first) / 86_400_000;
  // Under half a day is a morning's pace, not a day's.
  return mail.length < 5 || !done || days < 0.5 ? null : Math.max(1, Math.ceil(left / (done / days)));
}

export type { Part };
