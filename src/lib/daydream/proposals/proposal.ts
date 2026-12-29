// src/lib/daydream/proposals/proposal.ts
//
// A note thought through by the engine jkai's own long answers use (SR-Jkai-Core
// `jkai/thinking`). PURE and client-safe.
//
// John, 2026-12-27: "I don't want just a correlation, I want a truly reasoned
// proposal". A look finds something in seconds and guesses at a step, and most of
// those steps were "set a reminder to look into it". The best few of a day now go
// to the engine: it finds the real question, sends helpers to look things up,
// drafts, has the draft attacked, and comes back with what to do and why, or with
// "leave it". The note then says that.
//
// All of it is kept on the note as one entry in `proposed_actions`, as the second
// look is (`../second-look.ts`), so there is no table of its own.

import { splitNarrative } from '../think/explain';

export interface ProposalStep {
  who: 'jkai' | 'you';
  text: string;
  /** When he handed it to jkai. */
  takenAt?: string;
}
/** The shape SR-Jkai-Core answers in (`thinking/proposal.ts` there). */
export interface Proposal {
  title: string;
  recommendation: string;
  reasons: Array<{ point: string; from: string; url: string | null }>;
  against: string;
  options: Array<{ name: string; gist: string; picked: boolean }>;
  unsure: string;
  gain: string;
  effort: string;
  by: string | null;
  steps: ProposalStep[];
  prepared: { title: string; text: string } | null;
}
export type ThinkingState = 'asked' | 'thinking' | 'ready' | 'leave' | 'failed';
export interface Thinking {
  state: ThinkingState;
  /** When it got to this state. */
  at: string;
  /** The day it was handed over, for counting. */
  begun: string | null;
  by: 'daydream' | 'john';
  /** Its thread in jkai, where the working is and where he can talk it over. */
  threadId: string | null;
  /** The question it settled on. */
  question: string;
  steps: Array<{ title: string; status: string }>;
  proposal: Proposal | null;
  /** Why it says to leave it, or what went wrong. */
  why: string;
  /** What the note said before. */
  lead: { title: string; body: string } | null;
}

const KIND = 'thinking';
type Entry = { kind: string; label: string; payload: string };
const entries = (actions: unknown): Entry[] => (Array.isArray(actions) ? (actions as Entry[]) : []);
const text = (v: unknown): string => (typeof v === 'string' ? v : '');
const list = (v: unknown): Array<Record<string, unknown>> => (Array.isArray(v) ? v.filter((x): x is Record<string, unknown> => !!x && typeof x === 'object') : []);
const STATES: readonly ThinkingState[] = ['asked', 'thinking', 'ready', 'leave', 'failed'];

/** What came back over the wire or out of the row, or null when it is not a proposal. */
export function readProposal(v: unknown): Proposal | null {
  const p = v && typeof v === 'object' ? (v as Record<string, unknown>) : {};
  const ready = p.prepared && typeof p.prepared === 'object' ? (p.prepared as Record<string, unknown>) : null;
  const out: Proposal = {
    title: text(p.title), recommendation: text(p.recommendation), against: text(p.against), unsure: text(p.unsure), gain: text(p.gain), effort: text(p.effort),
    reasons: list(p.reasons).map((r) => ({ point: text(r.point), from: text(r.from), url: /^https?:\/\//.test(text(r.url)) ? text(r.url) : null })).filter((r) => r.point),
    options: list(p.options).map((o) => ({ name: text(o.name), gist: text(o.gist), picked: o.picked === true })).filter((o) => o.name),
    by: /^\d{4}-\d{2}-\d{2}$/.test(text(p.by)) ? text(p.by) : null,
    steps: list(p.steps).map((s): ProposalStep => ({ who: s.who === 'jkai' ? 'jkai' : 'you', text: text(s.text), ...(text(s.takenAt) ? { takenAt: text(s.takenAt) } : {}) })).filter((s) => s.text),
    prepared: ready && text(ready.text) ? { title: text(ready.title), text: text(ready.text) } : null,
  };
  return out.title && out.recommendation && out.reasons.length && out.steps.length ? out : null;
}

export function readThinking(actions: unknown): Thinking | null {
  const entry = entries(actions).find((a) => a?.kind === KIND);
  if (typeof entry?.payload !== 'string') return null;
  try {
    const v = JSON.parse(entry.payload) as Record<string, unknown>;
    if (!STATES.includes(v.state as ThinkingState)) return null;
    const lead = v.lead && typeof v.lead === 'object' ? (v.lead as Record<string, unknown>) : null;
    const t: Thinking = {
      state: v.state as ThinkingState, at: text(v.at), begun: text(v.begun) || null, by: v.by === 'john' ? 'john' : 'daydream', threadId: text(v.threadId) || null, question: text(v.question),
      steps: list(v.steps).map((s) => ({ title: text(s.title), status: text(s.status) })), proposal: readProposal(v.proposal), why: text(v.why), lead: lead && { title: text(lead.title), body: text(lead.body) },
    };
    return t.state === 'ready' && !t.proposal ? null : t;
  } catch {
    return null;
  }
}

export const withThinking = (actions: unknown, t: Thinking): Entry[] => [...withoutThinking(actions), { kind: KIND, label: 'Thought through', payload: JSON.stringify(t) }];
export const withoutThinking = (actions: unknown): Entry[] => entries(actions).filter((a) => a?.kind !== KIND);

/** The note's words once it is a proposal: whoever reads only the note (the phone, the briefing) gets the reasons too. */
export function noteWords(p: Proposal): { title: string; narrative: string } {
  const paras = [p.recommendation, p.reasons.map((r) => r.point.replace(/([^.!?])$/, '$1.')).join(' '), p.against ? `Against it: ${p.against}` : ''].filter(Boolean);
  return { title: p.title, narrative: `${paras.join('\n\n')}\n\nNext: ${p.steps[0].text}` };
}

/** Thought through, and best left. On the page it says so; nothing that picks a few notes for him picks it. */
export const isLeft = (t: { state: string } | null | undefined): boolean => t?.state === 'leave';

/** Told to leave it: may it go without a word? Not one he asked about or was told about, nor one the second look let onto the page (John, 2026-12-29: one check was hiding what the other had passed). */
export const goesQuietly = (n: { by: Thinking['by']; delivered: boolean; answered: boolean; went: 'tell' | 'page' | 'held' | null }): boolean =>
  n.by === 'daydream' && !n.delivered && !n.answered && n.went !== 'tell' && n.went !== 'page';

// ── How many ────────────────────────────────────────────────────────────────

export const PROPOSALS_KEY = 'daydream.proposals';
/** A day, by itself. Each one costs what several looks do. */
export const STOCK_PROPOSALS = 3;
export const PROPOSALS_MAX = 8;
export const readPerDay = (v: unknown): number | null => (typeof v === 'number' && Number.isInteger(v) && v >= 0 && v <= PROPOSALS_MAX ? v : null);

/** A look found it, and it goes to the engine rather than to his phone. On the page meanwhile. */
export const LEAD_REASON = 'feed_only: to be thought through';

// ── Which one next ──────────────────────────────────────────────────────────

/** A lead goes cold: what was noticed four days ago is on the page if he wants it thought through. */
const FRESH_MS = 72 * 3_600_000;
/** A week plan is a proposal already; an idea for the site has a queue of its own. A news note rests on a stranger's page, and is not taken to the engine by itself. */
const NOT_THESE = new Set(['think_health_plan', 'think_build', 'think_news']);

export interface LeadRow {
  id: string;
  kind: string;
  createdAt: Date;
  /** He has answered it, or something has been done with it. */
  settled: boolean;
  stale: boolean;
  thinking: Thinking | null;
  went: 'tell' | 'page' | 'held' | null;
}

/** The next to think through: what he asked for, oldest first, then the best that was found. Null when there is none. */
export function nextLead(rows: readonly LeadRow[], now: Date, roomToday: boolean): LeadRow | null {
  const asked = rows.filter((r) => r.thinking?.state === 'asked').sort((a, b) => a.thinking!.at.localeCompare(b.thinking!.at));
  if (asked.length || !roomToday) return asked[0] ?? null;
  const rank = (r: LeadRow) => (r.went === 'tell' ? 2 : r.went === 'page' ? 1 : 0);
  return rows
    .filter((r) => !r.thinking && !r.settled && !r.stale && r.went !== 'held' && !NOT_THESE.has(r.kind) && now.getTime() - r.createdAt.getTime() < FRESH_MS)
    .sort((a, b) => rank(b) - rank(a) || b.createdAt.getTime() - a.createdAt.getTime())[0] ?? null;
}

/** The lead's words, as the engine is given them. */
export function leadOf(n: { title: string; narrative: string | null; explanation: string; note: string | null }, sources: Array<{ label: string; text: string }>) {
  const { summary, next } = splitNarrative(n.narrative ?? n.explanation);
  return { title: n.title, body: summary || n.title, next: next ?? '', said: n.note ?? '', sources };
}

/** Where a jkai step is sent: its own thread, which holds the proposal. `passAsk` first (`$lib/nav/go`). */
export const stepHref = (threadId: string, step: string): string => `/jkai?c=${encodeURIComponent(threadId)}&q=${encodeURIComponent(step)}&send=1`;
export const threadHref = (threadId: string): string => `/jkai?c=${encodeURIComponent(threadId)}`;
