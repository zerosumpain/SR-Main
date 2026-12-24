// src/lib/selfimprove/handoff.ts
//
// What happens to an idea after he says yes. PURE.
//
// Accepted ideas used to go to the site's own builder, which could build only in
// SR-Main and got none of the first five live. Now a yes is a place in a queue
// that Claude Code works through, in the repository the idea belongs to. The
// queue is the accepted, open items on the improvement backlog: this module
// adds where each has got to, and thirty days after it ships, whether it worked.

/** One thing that can be counted, and what it should become. */
export interface Measure {
  what: string;
  now: string;
  target: string;
}

export const HANDOFF_STATES = ['queued', 'building', 'ready', 'live'] as const;
export type HandoffState = (typeof HANDOFF_STATES)[number];

export const STATE_LABEL: Record<HandoffState, string> = { queued: 'Waiting for Claude Code', building: 'Being built', ready: 'Ready for you to test', live: 'Live' };

export const CHECK_AFTER_DAYS = 30;

export const WORKED = ['worked', 'partly', 'no', 'cannot_tell'] as const;
export type Worked = (typeof WORKED)[number];
export const WORKED_LABEL: Record<Worked, string> = { worked: 'It worked', partly: 'It partly worked', no: 'It did not work', cannot_tell: 'Could not tell' };

/** Additive JSON on a backlog item (`handoff`). */
export interface Handoff {
  state: HandoffState;
  repo: string;
  page: string | null;
  surfaceId: string | null;
  size: string | null;
  measure: Measure | null;
  /** The daydream note he said yes to. */
  noteId: string | null;
  at: string;
  /** A preview to test, when it is ready. */
  link: string | null;
  prUrl: string | null;
  /** What the last session wanted the next one to know, or him. */
  note: string | null;
  liveAt: string | null;
  worked: { at: string; result: Worked; now: string; why: string } | null;
  /** When he tried it and said it is good. Kept only while it is ready. */
  approvedAt?: string | null;
  /** When he pressed Start. The worker on the home server takes the oldest; taking it, or giving it back, clears it. */
  startAt?: string | null;
}

/**
 * Where the worker may build: a repository whose checks run where code nobody
 * has read can do no harm. SR-Main's run on GitHub's machines, the others' in a
 * container made for each run and shut off from the home server. A session
 * builds the rest. Keep it the same as PLACES in the worker, which refuses any
 * other by itself.
 */
export const WORKER_REPOS: readonly string[] = [
  'SR-Main',
  'SR-Curriculum',
  'SR-Data-Standard-Designer',
  'SR-DataSpine',
  'SR-DfE-Data-Strategy',
  'SR-Drive',
  'SR-Flipper',
  'SR-Health',
  'SR-Jkai-Core',
  'SR-Policy-Engine',
  'SR-Spend',
  'SR-Spine',
  'SR-Workflows',
  'supply-chain-monitor',
];
export const canStart = (h: Handoff): boolean => h.state === 'queued' && !h.startAt && WORKER_REPOS.includes(h.repo);

/** He pressed Start on one that is waiting. */
export function startNow(h: Handoff, now: Date): ChangeResult {
  if (h.state !== 'queued') return { ok: false, reason: `It is ${STATE_LABEL[h.state].toLowerCase()}, so there is nothing to start.` };
  if (!WORKER_REPOS.includes(h.repo)) return { ok: false, reason: `Work in ${h.repo} is built in a Claude Code session, not by the worker.` };
  return { ok: true, handoff: { ...h, startAt: h.startAt ?? now.toISOString() } };
}

/** An item accepted before the queue existed: where it goes is a best guess, and says so. */
export function startHandoff(over: Partial<Handoff> & { repo: string; at: string }): Handoff {
  return { state: 'queued', page: null, surfaceId: null, size: null, measure: null, noteId: null, link: null, prUrl: null, note: null, liveAt: null, worked: null, ...over };
}

const NEXT: Record<HandoffState, readonly HandoffState[]> = {
  queued: ['building'],
  building: ['queued', 'ready', 'live'],
  ready: ['building', 'live'],
  live: [],
};

export interface HandoffChange {
  state?: HandoffState;
  link?: string | null;
  prUrl?: string | null;
  note?: string | null;
  repo?: string;
}

export type ChangeResult = { ok: true; handoff: Handoff } | { ok: false; reason: string };

const PR = /^https:\/\/github\.com\/zerosumpain\/[\w.-]+\/pull\/\d+$/;

/** One step for one item. Refuses a jump, so a card can never say "ready" for work nobody took. */
export function changeHandoff(h: Handoff, change: HandoffChange, now: Date): ChangeResult {
  const at = now.toISOString();
  // A preview is his to try, whether or not whoever built it remembered to say so.
  const state = change.state ?? (change.link && h.state === 'building' ? 'ready' : h.state);
  if (state !== h.state && !NEXT[h.state].includes(state)) return { ok: false, reason: `It is ${STATE_LABEL[h.state].toLowerCase()}: it cannot go straight to “${STATE_LABEL[state].toLowerCase()}”.` };
  if (change.prUrl && !PR.test(change.prUrl)) return { ok: false, reason: 'prUrl must be a pull request in one of the site’s repositories.' };
  if (change.link && !/^https?:\/\/\S+$/.test(change.link)) return { ok: false, reason: 'link must be a web address.' };
  const next: Handoff = {
    ...h,
    state,
    at: state === h.state ? h.at : at,
    repo: change.repo ?? h.repo,
    // Taking it up again makes the last preview an old one.
    link: change.link !== undefined ? change.link : state === 'building' && h.state !== 'building' ? null : h.link,
    prUrl: change.prUrl === undefined ? h.prUrl : change.prUrl,
    note: change.note === undefined ? h.note : change.note?.trim().slice(0, 600) || null,
    liveAt: state === 'live' ? (h.liveAt ?? at) : h.liveAt,
    approvedAt: state === 'ready' ? (h.approvedAt ?? null) : null,
    startAt: state === h.state && state === 'queued' && WORKER_REPOS.includes(change.repo ?? h.repo) ? (h.startAt ?? null) : null,
  };
  if (state === 'ready' && !next.prUrl && !next.link) return { ok: false, reason: 'Ready needs something for him to look at: its pull request, a preview link, or best both.' };
  return { ok: true, handoff: next };
}

/**
 * What he says of something ready to test. A yes stays where it is, marked, for
 * the next session to open or merge its pull request. A no goes back to the
 * queue, and must say why: that note is all the next session has to go on.
 */
export function answerHandoff(h: Handoff, answer: { good: true } | { good: false; why: string }, now: Date): ChangeResult {
  if (h.state !== 'ready') return { ok: false, reason: `It is ${STATE_LABEL[h.state].toLowerCase()}, so there is nothing to answer yet.` };
  if (answer.good) return { ok: true, handoff: { ...h, approvedAt: now.toISOString() } };
  const why = answer.why.trim();
  if (!why) return { ok: false, reason: 'Say what is wrong with it, so it can be put right.' };
  const taken = changeHandoff(h, { state: 'building' }, now);
  return taken.ok ? changeHandoff(taken.handoff, { state: 'queued', note: `Sent back after he tried it: ${why}` }, now) : taken;
}

/** `…/SR-Drive/pull/12` → { repo: 'SR-Drive', number: 12 } */
export function pullRequest(url: string | null): { repo: string; number: number } | null {
  const m = url ? /github\.com\/[\w.-]+\/([\w.-]+)\/pull\/(\d+)$/.exec(url) : null;
  return m ? { repo: m[1], number: Number(m[2]) } : null;
}

export interface ShippedPr {
  repo: string;
  number: number;
  at: string;
}

/** When the pull request behind an item went live, from the release log. Null while it has not. */
export function shippedAt(h: Handoff, shipped: readonly ShippedPr[]): string | null {
  const pr = pullRequest(h.prUrl);
  if (!pr || h.state === 'live') return null;
  return shipped.find((s) => s.number === pr.number && s.repo.toLowerCase() === pr.repo.toLowerCase())?.at ?? null;
}

/** Live for thirty days, with a number to check, and not checked yet. */
export function checkDue(h: Handoff | undefined, now: Date): boolean {
  return !!h && h.state === 'live' && !!h.liveAt && !!h.measure && !h.worked && now.getTime() - Date.parse(h.liveAt) >= CHECK_AFTER_DAYS * 86_400_000;
}

/** "It worked", "Live" and "Ready for you to test", newest kind of news first. */
export function weekOf(items: ReadonlyArray<{ title: string; handoff: Handoff }>, since: Date): string[] {
  const recent = (iso: string | null | undefined): boolean => !!iso && Date.parse(iso) >= since.getTime();
  return [
    ...items.filter((i) => recent(i.handoff.worked?.at)).map((i) => `${WORKED_LABEL[i.handoff.worked!.result]}: ${i.title}`),
    ...items.filter((i) => i.handoff.state === 'live' && recent(i.handoff.liveAt) && !recent(i.handoff.worked?.at)).map((i) => `Live: ${i.title}`),
    ...items.filter((i) => i.handoff.state === 'ready').map((i) => `Ready for you to test: ${i.title}`),
  ];
}

/** One line for a card: where it is, and what came of it. */
export function handoffLine(h: Handoff): string {
  if (h.worked) return `${WORKED_LABEL[h.worked.result]}: ${h.worked.why}`;
  if (h.state === 'queued') return `Waiting for Claude Code, in ${h.repo}`;
  return STATE_LABEL[h.state];
}
