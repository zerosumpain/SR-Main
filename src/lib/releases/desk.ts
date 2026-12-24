/**
 * The desk at /releases/pulls: every piece of work between a yes and live, once,
 * in the order it wants John. PURE.
 *
 * The same work used to be in up to three places: an accepted idea in the site
 * queue, a build on /jkai/develop, and a pull request on GitHub. The queue and
 * the builds both record the pull request they opened, so that address is the
 * join, and a pull request carries the idea it came from instead of repeating it.
 */
import type { DevelopRow } from '$lib/builds/develop-rows';
import type { DeskPull, MergeVerdict } from '$lib/github/pull-desk.server';
import type { PAINTS } from '$lib/now/palette';
import { pullRequest, type Handoff } from '$lib/selfimprove/handoff';

export type Origin = 'idea' | 'develop' | 'change' | 'upkeep' | 'rollback';
/** Where it has got to, left to right on the cover. */
export type Bay = 'accepted' | 'building' | 'checking' | 'yours';
export type Group = 'you' | 'moving' | 'line' | 'quiet';

export const ORIGIN: Readonly<Record<Origin, { label: string; paint: (typeof PAINTS)[number]; means: string }>> = {
  idea: { label: 'Idea', paint: 'orange', means: 'An idea you said yes to' },
  develop: { label: 'Develop', paint: 'pale', means: 'Asked for on Develop' },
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
export type DevelopWork = DevelopRow & { prUrl: string | null; backlogSlug: string | null };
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
  /** Without its owner. Empty for a build that has no repository yet. */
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
  at: string;
  pull: DeskPullView | null;
}

export interface Gone {
  pull: DeskPull;
  origin: Origin;
  /** The idea or build it came from. */
  home: string | null;
  /** The release that carried it, from the release log. */
  release: { version: string; at: string } | null;
}

export interface Desk {
  work: Work[];
  gone: Gone[];
  /** Builds on Develop that were stopped, or have not moved for QUIET_DAYS: a count, because they are listed there. */
  quietBuilds: number;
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
  builds: readonly DevelopWork[];
  released: readonly ReleasedPull[];
}

const short = (repo: string) => repo.split('/').pop() ?? repo;
const at = (repo: string, number: number) => `${short(repo).toLowerCase()}-${number}`;
const atUrl = (url: string | null | undefined) => {
  const pr = pullRequest(url ?? null);
  return pr ? at(pr.repo, pr.number) : null;
};
const norm = (s: string) => s.trim().toLowerCase().replace(/[^a-z0-9]+/g, ' ');
const queueHome = (slug: string) => `/jkai/develop/backlog?item=${encodeURIComponent(slug)}`;
const promiseOf = (h: Handoff) => (h.measure ? `${h.measure.what}: from ${h.measure.now} to ${h.measure.target}` : '');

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
  if (h.state === 'queued') return { bay: 'accepted', group: 'line', step: 'Waiting for Claude Code', trouble: false };
  if (h.state === 'building') return { bay: 'building', group: 'moving', step: 'Being built', trouble: false };
  if (h.approvedAt) return { bay: 'building', group: 'moving', step: 'You said it is good. Claude Code merges it next', trouble: false };
  return { bay: 'yours', group: 'you', step: 'Ready for you to test', trouble: false };
}

/** What he can finish now comes first: things to try, merges, builds waiting on him; then what is stuck, then tidying. */
const rank = (w: Work): number => (w.pull?.supersededBy ? 4 : w.trouble ? 3 : w.answer ? 0 : w.pull ? 1 : 2);
const GROUPS: readonly Group[] = ['you', 'moving', 'line', 'quiet'];

export function buildDesk(input: DeskInput, now = Date.now()): Desk {
  const quietBefore = now - QUIET_DAYS * 86_400_000;
  const ideas = new Map(input.queue.flatMap((q) => { const k = atUrl(q.handoff.prUrl); return k ? [[k, q] as const] : []; }));
  const builds = new Map(input.builds.flatMap((b) => { const k = atUrl(b.prUrl); return k ? [[k, b] as const] : []; }));
  const work: Work[] = [];
  /** Pull requests this page shows, open or merged: whatever points at one is not repeated. */
  const seen = new Set([...input.open, ...input.merged].map((p) => at(p.repo, p.number)));

  for (const p of input.open) {
    const key = at(p.repo, p.number);
    const idea = ideas.get(key);
    const build = idea ? undefined : builds.get(key);
    const h = idea?.handoff;
    work.push({
      key, title: p.title, repo: short(p.repo), pull: p, at: p.updatedAt,
      origin: idea ? 'idea' : build ? 'develop' : originOf(p),
      ...pullStep(p, quietBefore),
      why: idea?.detail ?? build?.detail ?? '',
      promise: h ? promiseOf(h) : '',
      mustHave: idea?.criteria ?? [],
      note: h?.note ?? '',
      test: h?.state === 'ready' ? h.link : null,
      home: idea ? queueHome(idea.slug) : build ? `/jkai/develop/${build.buildId}` : null,
      // An open pull request is answered by merging it; only a no needs the queue.
      answer: h?.state === 'ready' ? idea!.slug : null,
    });
  }

  for (const q of input.queue) {
    const h = q.handoff;
    const pr = atUrl(h.prUrl);
    if (h.state === 'live' || (pr && seen.has(pr))) continue;
    work.push({
      key: `idea-${q.slug}`, origin: 'idea', title: q.title, repo: h.repo, pull: null, at: h.at, ...queueStep(h),
      why: q.detail, promise: promiseOf(h), mustHave: q.criteria, note: h.note ?? '',
      test: h.state === 'ready' ? (h.link ?? h.prUrl) : null,
      home: queueHome(q.slug),
      answer: h.state === 'ready' && !h.approvedAt ? q.slug : null,
    });
  }

  // An idea now goes to the site queue, so a build Develop once started for the
  // same idea is an old copy of it, whatever that build says it is waiting for.
  const taken = new Set(input.queue.flatMap((q) => [q.slug, norm(q.title)]));
  let quietBuilds = 0;
  for (const b of input.builds) {
    const pr = atUrl(b.prUrl);
    if (b.group === 'done' || (pr && seen.has(pr))) continue;
    if (taken.has(norm(b.title)) || (b.backlogSlug && taken.has(b.backlogSlug))) continue;
    // One he stopped himself is not asking for anything; one that failed is.
    if (Date.parse(b.updatedAt) < quietBefore || (b.group === 'stopped' && b.tone !== 'urgent')) { quietBuilds += 1; continue; }
    const yours = b.group !== 'underway';
    work.push({
      key: `build-${b.buildId}`, origin: 'develop', title: b.title, repo: '', pull: null, at: b.updatedAt,
      bay: yours ? 'yours' : b.prUrl ? 'checking' : 'building', group: yours ? 'you' : 'moving', step: b.step, trouble: b.tone === 'urgent',
      why: b.detail, promise: '', mustHave: [], note: '', test: null, home: `/jkai/develop/${b.buildId}`, answer: null,
    });
  }

  work.sort((a, b) => GROUPS.indexOf(a.group) - GROUPS.indexOf(b.group) || (a.group === 'you' ? rank(a) - rank(b) : 0) || b.at.localeCompare(a.at));

  const releases = new Map(input.released.map((r) => [at(r.repo, r.number), r]));
  const gone = input.merged.map((pull): Gone => {
    const key = at(pull.repo, pull.number);
    const idea = ideas.get(key);
    const build = idea ? undefined : builds.get(key);
    const r = releases.get(key);
    return {
      pull,
      origin: idea ? 'idea' : build ? 'develop' : originOf(pull),
      home: idea ? queueHome(idea.slug) : build ? `/jkai/develop/${build.buildId}` : null,
      release: r ? { version: r.version, at: r.at } : null,
    };
  });
  return { work, gone, quietBuilds };
}

/** Merged minutes ago and no release yet: worth looking again shortly. */
export const stillLanding = (g: Gone, now: number): boolean => !g.release && !!g.pull.mergedAt && now - Date.parse(g.pull.mergedAt) < 30 * 60_000;
