/**
 * The desk at /releases/work: every piece of work between a yes and live, once,
 * in the order it wants John. PURE.
 *
 * Work is in up to two places: Claude Code's queue, and a pull request on
 * GitHub. The queue records the pull request it opened, so that address is the
 * join, and a pull request carries the idea it came from instead of repeating it.
 */
import { ideaHref } from '$lib/daydream/idea-href';
import type { DeskPull, MergeVerdict } from '$lib/github/pull-desk.server';
import type { PAINTS } from '$lib/now/palette';
import { WORKED_LABEL, WORKER_REPOS, canStart, pullRequest, type Handoff } from '$lib/selfimprove/handoff';

export type Origin = 'idea' | 'suggested' | 'change' | 'upkeep' | 'rollback';
/** Where it has got to, left to right on the cover. */
export type Bay = 'accepted' | 'building' | 'checking' | 'yours';
export type Group = 'you' | 'moving' | 'line' | 'quiet';

export const ORIGIN: Readonly<Record<Origin, { label: string; paint: (typeof PAINTS)[number]; means: string }>> = {
  idea: { label: 'Yours', paint: 'orange', means: 'Asked for, or an idea you said yes to' },
  suggested: { label: 'Suggested', paint: 'paper', means: 'An idea you have not answered' },
  change: { label: 'Change', paint: 'paper', means: 'A pull request of its own' },
  upkeep: { label: 'Upkeep', paint: 'ink', means: 'A new version of a package' },
  rollback: { label: 'Rollback', paint: 'rust', means: 'Undoes something that went out' },
};
export const BAYS: readonly { id: Bay; label: string }[] = [
  { id: 'accepted', label: 'Accepted' },
  { id: 'building', label: 'Being built' },
  { id: 'checking', label: 'In checks' },
  { id: 'yours', label: 'Yours' },
];

/** Untouched for this long, it has gone quiet rather than being under way. */
export const QUIET_DAYS = 21;

export type DeskPullView = DeskPull & { verdict: MergeVerdict };

export interface QueueWork {
  slug: string;
  title: string;
  detail: string;
  criteria: string[];
  handoff: Handoff;
}
export interface ReleasedPull {
  repo: string;
  number: number;
  version: string;
  at: string;
}

export interface Work {
  /** Also the row's id on the page. */
  key: string;
  origin: Origin;
  title: string;
  /** Without its owner. */
  repo: string;
  bay: Bay;
  group: Group;
  /** The next thing to happen to it, in words. */
  step: string;
  /** Something is wrong, rather than merely waiting. */
  trouble: boolean;
  /** What it is for, from whoever asked for it. */
  why: string;
  /** The number it was promised to move. */
  promise: string;
  mustHave: string[];
  /** The last session's word to him. */
  note: string;
  /** A preview to try. */
  test: string | null;
  /** The page it came from. */
  home: string | null;
  /** In the site queue and ready for his answer. */
  answer: string | null;
  /** In the site queue and not started, so he can still take it out. */
  drop: string | null;
  /** Waiting, and the worker on the home server may build it. */
  start: string | null;
  /** Not answered yet: what his yes or no is sent for. Only on the ideas pages. */
  suggestion?: string;
  /** Who suggested it. */
  from?: string;
  at: string;
  pull: DeskPullView | null;
}

export interface Gone {
  pull: DeskPull;
  /** The idea's own name when it came from one. */
  title: string;
  origin: Origin;
  /** The idea it came from. */
  home: string | null;
  /** The release that carried it, from the release log. */
  release: { version: string; at: string } | null;
}

export interface Desk {
  work: Work[];
  gone: Gone[];
}

/** The desk as the page gets it. */
export interface LoadedDesk extends Desk {
  /** What could not be read, in words, and why. */
  missing: { what: string; error: string }[];
  github: boolean;
  now: string;
}

export interface DeskInput {
  open: readonly DeskPullView[];
  merged: readonly DeskPull[];
  queue: readonly QueueWork[];
  released: readonly ReleasedPull[];
}

const short = (repo: string) => repo.split('/').pop() ?? repo;
const at = (repo: string, number: number) => `${short(repo).toLowerCase()}-${number}`;
const atUrl = (url: string | null | undefined) => {
  const pr = pullRequest(url ?? null);
  return pr ? at(pr.repo, pr.number) : null;
};
const promised = (m: Handoff['measure'] | undefined): string => (m ? `${m.what}: from ${m.now} to ${m.target}` : '');
const promiseOf = (h: Handoff) => promised(h.measure);

function originOf(p: Pick<DeskPull, 'branch' | 'title'>): Origin {
  if (p.branch.startsWith('deps/')) return 'upkeep';
  if (p.title.startsWith('Revert "')) return 'rollback';
  return 'change';
}

/** Where a pull request stands, and what is next. */
function pullStep(p: DeskPullView, quietBefore: number): Pick<Work, 'bay' | 'group' | 'step' | 'trouble'> {
  const you = (step: string, trouble = false) => ({ bay: 'yours' as const, group: 'you' as const, step, trouble });
  if (p.supersededBy) return you(`Close it: #${p.supersededBy} replaces it`);
  if (Date.parse(p.updatedAt) < quietBefore) return { ...you(p.verdict.ready ? 'Merge it or close it' : p.verdict.reason), group: 'quiet' };
  if (p.verdict.ready) return you('Ready to merge');
  if (p.isDraft) return { bay: 'building', group: 'moving', step: 'Still a draft', trouble: false };
  if (p.mergeable === 'CONFLICTING') return you('Conflicts with its base branch', true);
  if (p.checkState === 'FAILURE' || p.checkState === 'ERROR') return you('Checks failed', true);
  return { bay: 'checking', group: 'moving', step: p.verdict.reason, trouble: false };
}

/** Where an accepted idea stands while it has no open pull request. */
function queueStep(h: Handoff): Pick<Work, 'bay' | 'group' | 'step' | 'trouble'> {
  if (h.state === 'queued') {
    const step = h.startAt ? 'Started. The home server takes it next' : WORKER_REPOS.includes(h.repo) ? 'Waiting for you to start it' : 'Waiting for a Claude Code session';
    return { bay: 'accepted', group: h.startAt ? 'moving' : 'line', step, trouble: false };
  }
  if (h.state === 'building') return { bay: 'building', group: 'moving', step: 'Being built', trouble: false };
  if (h.approvedAt) return { bay: 'building', group: 'moving', step: h.prUrl ? 'You said it is good. Claude Code merges it next' : 'You said it is good. Claude Code opens its pull request next', trouble: false };
  return { bay: 'yours', group: 'you', step: 'Ready for you to test', trouble: false };
}

/** What an idea says after its name: his own ask begins with it. */
const beyondTitle = (q: { title: string; detail: string }): string => (q.detail.startsWith(q.title) ? q.detail.slice(q.title.length).replace(/^[.\s]+/, '') : q.detail);

/** What he can finish now comes first: things to try, then merges; then what is stuck, then tidying. */
const rank = (w: Work): number => (w.pull?.supersededBy ? 3 : w.trouble ? 2 : w.answer ? 0 : 1);
const GROUPS: readonly Group[] = ['you', 'moving', 'line', 'quiet'];

export function buildDesk(input: DeskInput, now = Date.now()): Desk {
  const quietBefore = now - QUIET_DAYS * 86_400_000;
  const ideas = new Map(input.queue.flatMap((q) => { const k = atUrl(q.handoff.prUrl); return k ? [[k, q] as const] : []; }));
  const work: Work[] = [];
  /** Pull requests this page shows, open or merged: whatever points at one is not repeated. */
  const seen = new Set([...input.open, ...input.merged].map((p) => at(p.repo, p.number)));

  for (const p of input.open) {
    const key = at(p.repo, p.number);
    const idea = ideas.get(key);
    const h = idea?.handoff;
    work.push({
      // It keeps the name he said yes to, whatever its pull request is called.
      key, title: idea?.title ?? p.title, repo: short(p.repo), pull: p, at: p.updatedAt,
      origin: idea ? 'idea' : originOf(p),
      ...pullStep(p, quietBefore),
      why: idea ? beyondTitle(idea) : '',
      promise: h ? promiseOf(h) : '',
      mustHave: idea?.criteria ?? [],
      note: h?.note ?? '',
      test: h?.state === 'ready' ? h.link : null,
      home: idea ? ideaHref(idea.slug) : null,
      // An open pull request is answered by merging it; only a no needs the queue.
      answer: h?.state === 'ready' ? idea!.slug : null,
      drop: null,
      start: h && canStart(h) ? idea!.slug : null,
    });
  }

  for (const q of input.queue) {
    const h = q.handoff;
    const pr = atUrl(h.prUrl);
    if (h.state === 'live' || (pr && seen.has(pr))) continue;
    work.push({
      key: `idea-${q.slug}`, origin: 'idea', title: q.title, repo: h.repo, pull: null, at: h.at, ...queueStep(h),
      why: beyondTitle(q), promise: promiseOf(h), mustHave: q.criteria, note: h.note ?? '',
      test: h.state === 'ready' ? (h.link ?? h.prUrl) : null,
      home: ideaHref(q.slug),
      answer: h.state === 'ready' && !h.approvedAt ? q.slug : null,
      drop: h.state === 'queued' && !h.prUrl ? q.slug : null,
      start: canStart(h) ? q.slug : null,
    });
  }

  work.sort((a, b) => GROUPS.indexOf(a.group) - GROUPS.indexOf(b.group) || (a.group === 'you' ? rank(a) - rank(b) : 0) || b.at.localeCompare(a.at));

  const releases = new Map(input.released.map((r) => [at(r.repo, r.number), r]));
  const gone = input.merged.map((pull): Gone => {
    const key = at(pull.repo, pull.number);
    const idea = ideas.get(key);
    const r = releases.get(key);
    return {
      pull,
      title: idea?.title ?? pull.title,
      origin: idea ? 'idea' : originOf(pull),
      home: idea ? ideaHref(idea.slug) : null,
      release: r ? { version: r.version, at: r.at } : null,
    };
  });
  return { work, gone };
}

/** What the log says of a release that came from an idea. */
export interface ShippedIdea { title: string; href: string; worked: string | null }

/** His ideas by the pull request that built them, for the log. */
export function ideasByPull(queue: DeskInput['queue']): Record<string, ShippedIdea> {
  return Object.fromEntries(queue.flatMap((q) => {
    const key = atUrl(q.handoff.prUrl);
    return key ? [[key, { title: q.title, href: ideaHref(q.slug), worked: q.handoff.worked ? WORKED_LABEL[q.handoff.worked.result] : null }]] : [];
  }));
}

export const ideasOf = (ideas: Record<string, ShippedIdea>, repo: string, prs: readonly number[]): ShippedIdea[] =>
  prs.flatMap((n) => ideas[at(repo, n)] ?? []);

export interface Suggested {
  /** `item:<slug>` on the backlog, or `note:<id>` from the daily review. */
  id: string;
  title: string;
  detail: string;
  from: string;
  at: string;
  repo: string;
  measure?: Handoff['measure'];
  mustHave?: string[];
  home: string;
}

/** An idea nobody has answered, as the same row the desk draws, so it is one thing from here to live. */
export function suggestedWork(s: Suggested): Work {
  return {
    key: s.id.replace(':', '-'), origin: 'suggested', title: s.title, repo: s.repo, pull: null, at: s.at,
    bay: 'accepted', group: 'you', step: 'Waiting for your answer', trouble: false,
    why: beyondTitle(s), promise: promised(s.measure), mustHave: s.mustHave ?? [], note: '',
    test: null, home: s.home, answer: null, drop: null, start: null, suggestion: s.id, from: s.from,
  };
}

/** Merged minutes ago and no release yet: worth looking again shortly. */
export const stillLanding = (g: Gone, now: number): boolean => !g.release && !!g.pull.mergedAt && now - Date.parse(g.pull.mergedAt) < 30 * 60_000;
