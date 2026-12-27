// build.ts — the words for the Build pages. Words only: stage names, caps and counts come
// from the feature through `facts.server.ts`, and the live counts through `live.server.ts`.
//
// Every map is keyed by the feature's own type with `satisfies`, so a state, phase or
// source added to the queue fails svelte-check here until it has a sentence.

import type { HandoffState } from '$lib/selfimprove/handoff';
import type { RepoVerificationPhase } from '$lib/verification/repo';
import type { PhaseName } from '$lib/selfimprove/types';
import type { IdeaSource } from '$lib/selfimprove/intake';
import type { EDGE_KINDS, GateName } from './codegraph';
import type { Twin } from './daydream';

type EdgeKind = (typeof EDGE_KINDS)[number];

/** An idea's journey: the queue's own states, with the suggestion before them and the check after. */
export const JOURNEY_COPY = {
  suggested: { label: 'Suggested', plain: 'Something thinks the site could be better, and says why. It waits for me to say yes or no.', eng: 'An open backlog item nobody has accepted. It is never worked in this state.' },
  queued: { label: 'Accepted', plain: 'I said yes, so it has a place in the queue and the name of the repository it belongs to.', eng: 'Accepted, with a handoff: the repository, the page, and what should be different afterwards.' },
  building: { label: 'Being built', plain: 'Claude Code has taken it and is writing it in its own copy of that repository.', eng: 'One session claims the item and works in an isolated worktree, running the repository’s gate.' },
  ready: { label: 'Mine to test', plain: 'There’s a pull request, and somewhere to try it. Nothing moves until I say it’s good, or send it back with what’s wrong.', eng: 'Refused without a pull request, so my yes is always a merge. Sending it back returns it to building with my note.' },
  live: { label: 'Live', plain: 'Merged, checked by GitHub, and the real site is serving it.', eng: 'Merged through CI and released like any other change.' },
  checked: { label: 'Did it work?', plain: 'A month later it goes back and looks at whether the thing it was meant to change has changed.', eng: 'The measure written down when the idea was accepted is read again, and the verdict is kept on the item.' },
} satisfies Record<'suggested' | HandoffState | 'checked', Twin & { label: string }>;

/** The live board groups accepted ideas by where they have got to. */
export const LANE_COPY = {
  queued: 'Waiting their turn',
  building: 'Being built',
  ready: 'Mine to test',
  live: 'Live',
} satisfies Record<HandoffState, string>;

/** The proof chain a repo build walks after the code is written. */
export const VERIFY_COPY = {
  feedback_gate: { label: 'Gate', plain: 'Type check, tests and build, the same commands I’d run.', eng: 'The repository’s own gate command, run in the worktree. A failure goes back to the agent as feedback.' },
  release_candidate: { label: 'Candidate', plain: 'The passing version is frozen so what’s reviewed is what ships.', eng: 'The passing revision is pinned as the release candidate. Everything after refers to it.' },
  publish: { label: 'Publish', plain: 'It’s pushed to GitHub.', eng: 'Branch pushed and the pull request opened.' },
  ci: { label: 'CI', plain: 'GitHub runs every check again on its own machines.', eng: 'The same CI any human PR gets, including the risk tier that refuses protected paths.' },
  deploy: { label: 'Deploy', plain: 'If it merges, the site confirms it’s serving the new code.', eng: 'Production reports the merge commit before the change counts as live.' },
} satisfies Record<RepoVerificationPhase, Twin & { label: string }>;

export const GATE_COPY = {
  vitest: 'unit tests',
  typecheck: 'TypeScript types',
  'svelte-check': 'component types',
  build: 'production build',
  lint: 'lint and format',
  gate: 'the whole chain',
  cmd: 'any other command',
} satisfies Record<GateName, string>;

/** The nightly run, phase by phase, in the order it runs them. */
export const PHASE_COPY = {
  gather: { plain: 'Collects yesterday’s questions and tool results.', eng: 'Gathers recent messages and the tool audit for the phases after it.' },
  learn: { plain: 'Works out what it couldn’t do and what would have helped.', eng: 'Turns the signals into insights and a list of opportunities. They are read by the daily site review, not filed as ideas.' },
  discover: { plain: 'Retired. It used to search the web for services nobody had asked for.', eng: 'Kept in the run record, always skipped, so every night’s record has the same shape. Ideas for the site come from the daily site review.' },
  build: { plain: 'Retired. It used to write new tools by itself. Tool ideas now go through the backlog like everything else.', eng: 'Kept in the run record, always skipped, so every night’s record has the same shape.', retired: true },
  repair: { plain: 'Fixes tools that have started failing.', eng: 'Re-authors broken runtime tools, smoke-tested in an empty sandbox before they’re reinstated.' },
  propose: { plain: 'Sets up any watch I’ve agreed to, and counts the ideas waiting to be built.', eng: 'Turns an accepted watch into a monitor. An accepted build waits in the Claude Code queue, to be worked in the repository it belongs to.' },
  optimise: { plain: 'Checks whether it’s answering with fewer steps than before.', eng: 'Measures tool calls per answered question and judges any live trial. Last, so it’s the phase that gets squeezed.' },
  report: { plain: 'Writes up the night and tells me.', eng: 'Persists one run record and sends the summary.' },
} satisfies Record<PhaseName, Twin & { retired?: boolean }>;

/** Where backlog ideas come from. Retired channels are kept because old rows carry them. */
export const SOURCE_COPY = {
  owner: 'I added it',
  question: 'from a question I asked',
  think: 'a daydream note',
  fault: 'an old fault record (retired)',
  doctor: 'the workflow doctor',
  starved: 'a tool that kept coming up short',
  health: 'tool health checks',
  appetite: 'the old appetite ledger (retired)',
  engine: 'the improvement engine',
  toolsmith: 'the old toolsmith (retired)',
  trace: 'a chat trace',
  chat: 'something I asked for in chat',
  phone: 'something I asked for on my phone',
  'capability-gap': 'something I asked jkai for that is not built yet',
  unattributed: 'from before sources were recorded',
} satisfies Record<IdeaSource, string>;

export const EDGE_COPY = {
  co_change: 'files that change together',
  needs_context: 'a file you need to read first',
  gated_by: 'the check that guards a file',
  imports: 'a code import',
  fixed_by: 'the change that fixed a failure',
  tests: 'a test that covers a file',
  references: 'a lesson that names a file',
} satisfies Record<EdgeKind, string>;

/** The heartbeat activities that run daydream and the builder. Names are checked against the registry. */
export const HEARTBEAT_ACTIVITIES = [
  'daydream-think',
  'daydream-features',
  'daydream-notebook',
  'daydream-memory',
  'daydream-bank',
  'daydream-improve',
  'daydream-stale-sweep',
  'daydream-site-review',
] as const;
export type HeartbeatActivity = (typeof HEARTBEAT_ACTIVITIES)[number];

/**
 * Daydream-named activities deliberately left off the public pages, each with its reason.
 * The drift test makes every new daydream or build activity land in one list or the other.
 */
export const HIDDEN_ACTIVITIES: Record<string, string> = {
  'daydream-observe': 'polls where the household is; family location is never described publicly',
  'daydream-places': 'clusters the household trail into places; same reason',
  'daydream-mail': 'works through what my mail, calendar and documents say; correspondence is never described publicly',
  'daydream-joined': 'joins my mail, calendar, documents and movements; same reason',
  'daydream-here': 'matches where I am against my mail; same reason',
  'daydream-habits': 'looks at what I hold when I arrive somewhere or something in my diary is close; same reason',
  'daydream-propose': 'thinks those same notes through; same reason',
  'daydream-mull': 'goes back to what I asked in my chats; same reason',
  'daydream-brief': 'weighs what is waiting for me before the morning message; same reason',
  'daydream-news': 'reads the news against what I open, save and ask about; same reason',
};

export const ACTIVITY_COPY = {
  'daydream-think': 'asks one question and writes notes',
  'daydream-site-review': 'looks hard at one page or app a day and proposes a change',
  'daydream-features': 'rebuilds the daily table it correlates over',
  'daydream-notebook': 'reads my notebook and plans short research',
  'daydream-memory': 'distils the day into lessons',
  'daydream-bank': 'pulls bank spend for the money questions',
  'daydream-improve': 'the nightly self-improvement run',
  'daydream-stale-sweep': 'files notes left past their date after a grace period',
} satisfies Record<HeartbeatActivity, string>;

export const BUILD_COPY = {
  hub: {
    strap: 'It builds the ideas I say yes to',
    headline: ['It builds', 'its own', 'upgrades'],
    lede: 'Ideas from daydream, from my questions and from its own mistakes all land in one queue. The ones I accept are built in a private copy, shown to me working, checked the way my own changes are, and only then released, through the same door every change on this site takes.',
  },
  develop: {
    line: { plain: 'An idea I’ve said yes to joins one queue. Claude Code takes it, builds it in the repository it belongs to, and hands it back for me to try before anything goes live.', eng: 'One queue over the improvement backlog. Each accepted item carries a handoff that moves through fixed states, and refuses to skip one.' },
  },
  backlog: {
    line: { plain: 'Every idea, from wherever it came, lands in one queue, and waits there for my yes.', eng: 'One intake, one list of open ideas, and one queue of accepted work.' },
  },
  verify: {
    line: { plain: 'A build has to prove itself the same way my own changes do, then again on GitHub.', eng: 'Every change walks a fixed verification chain, against the exact revision that will ship.' },
    rails: { plain: 'Some files are off limits to it entirely. Changes there always wait for me, however small.', eng: 'Protected paths force the high risk tier, which is never auto-merged. Tool code it writes runs in an empty sandbox namespace, not the server.' },
  },
  codegraph: {
    line: { plain: 'Every build used to leave notes about what broke and what fixed it, and the next build read them first.', eng: 'A retired typed graph of files, gates, episodes and lessons, queried by fingerprint and file set, ranked by outcome evidence.' },
    ranking: { plain: 'A lesson that kept helping rose. One that kept not helping sank. Whether it helped was judged by what the build did next, not by a model’s opinion.', eng: 'Serves were resolved mechanically from whether the triggering fingerprint recurred. Rank blended outcome evidence, a verdict weight and staleness of cited paths.' },
  },
} as const;

/** The redesigned pages' extra words. Same rules: no figures, a twin for every line. */
export const BACKLOG_COPY = {
  rivers: { plain: 'one of the ways an idea can reach the queue. However it arrives, it waits in the same line as everything else.', eng: 'an intake channel. Every channel files into the one backlog, deduplicated by key, so provenance is kept but there is no side door.' },
  answer: { plain: 'Every idea has one page, and the same page follows it from the day it was suggested to the day it’s checked. Pick a step to see what happens there.', eng: 'One backlog item and one address from suggestion to verdict. The state is derived from the acceptance and the handoff, never set by hand.' },
  gaps: { plain: 'When I ask jkai for something it can’t do yet, it doesn’t pretend. It files the ask on the backlog in my words, so it can be built later.', eng: 'A capability gap is queued from the chat call and drained into the backlog out of band, so nothing is filed inside the turn. Kept as quoted data, never as a brief.' },
  tap: { plain: 'Every idea waits for me to say yes, wherever it came from. Once I do, it is built in the repository it belongs to.', eng: 'Nothing is dispatched unattended. An accepted brief joins the Claude Code queue, which names the repository.' },
  night: { plain: 'While the house is asleep it works through the night in a fixed order, on a strict allowance.', eng: 'One heartbeat run walks the phases in order under hard budget and work caps.' },
  heartbeat: { plain: 'The little jobs behind daydream and the builder, each on its own clock. The bright part of a ring is when it may run.', eng: 'Heartbeat registry entries for the daydream and builder activities, with default cadence and active-hours window.' },
} as const;

/** Asking for a change, and what stops one going out alone. */
export const DEVELOP_COPY = {
  line: { plain: 'Press play and watch one idea travel the whole line. The ones marked “my move” are where it waits for me.', eng: 'The queue’s states in order. The ones marked “my move” block on the owner.' },
  ask: { plain: 'I can write what I want in a box on the site, say it to jkai, or say yes to something daydream suggested. All three end up in the same queue, and look the same once they’re there.', eng: 'The ask form, the develop_commission tool and an accepted suggestion all write the same backlog item, already accepted.' },
  card: { plain: 'When I ask in chat it shows me a card first: what it understood, which repository it’s for and how many are ahead of it. Nothing joins the queue until I confirm.', eng: 'develop_quote builds the card from the same placement the queue will use. develop_commission is confirm-always.' },
  refuse: { plain: 'It refuses when it can’t be sure I’m there: not from WhatsApp, not from a background job, and not from my phone without Face ID.', eng: 'Refused unless the sealed principal is the owner, attended, in a browser session or on a phone whose signature checks out against the key it registered.' },
  same: { plain: 'Asking twice for the same thing gets me the one already in the queue, not a second one.', eng: 'The item’s key is derived from the ask, so a repeat finds the open item and returns it.' },
  merge: { plain: 'It can write the change and open the pull request. It can’t press merge. That waits for me to try it.', eng: 'The session opens a pull request and stops. The item can’t be marked ready without one, and merging follows the owner’s approval.' },
} as const;

export const VERIFY_EXTRA = {
  chain: { plain: 'Pick a link and snap it. Everything after a broken link never happens, so nothing reaches the live site on a failed check.', eng: 'Phases run strictly in order and a failure is terminal for the candidate, so later phases never run on a red one.' },
  snapped: { plain: 'Snapped. Nothing after this point runs, and the live site stays exactly as it was.', eng: 'Failure recorded against the candidate. Downstream phases are skipped and production is untouched.' },
  whole: { plain: 'The chain is whole, so the change reaches the live site, and the site confirms it is really serving it.', eng: 'All phases green, and the deploy phase confirms production reports the merge commit.' },
  gates: { plain: 'Each check has a name, so when one fails it says which wall was hit.', eng: 'Every gate reports under its own name, and a failure is terminal for the candidate.' },
  reviewer: { plain: 'When an idea is for making something better, what should change is written down before anyone builds it, so the check a month later can’t pick its own yardstick.', eng: 'The measure, its value now and its target are stored on the item at acceptance. The later check reads those, never a fresh choice.' },
} as const;

export const CODEGRAPH_EXTRA = {
  graph: { plain: 'A sketch of the build’s old memory. Drag anything about. Pick a kind of link to see what it joined.', eng: 'A schematic of the typed graph. Node kinds are illustrative; the edge kinds are the list it had when it was retired.' },
  nodes: {
    file: 'a file in the site’s code',
    test: 'a test that checks something',
    gate: 'a check a change must pass',
    episode: 'one past build, and what happened',
    lesson: 'what was learned from it',
  },
  budget: { plain: 'A build could ask its memory questions, but every answer was cut to size so one question couldn’t crowd out the work.', eng: 'Results were character-budgeted per query, with a hard ceiling, and hop and result limits bounded traversal.' },
} as const;

export const BUILD_HUB_COPY = {
  live: { plain: 'Everything I have asked it to build, and where each has got to. Totals only.', eng: 'Accepted items grouped by the queue’s own states. Counts only.' },
} as const;
