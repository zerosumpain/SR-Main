// src/lib/builds/develop-rows.ts
//
// One line per feature on /jkai/develop: which of four groups it is in, and
// the next thing to do about it, in words. PURE.
//
// The page used to sort features by where the product had got to (in brief,
// building, in review, accepted, shipped), which left John working out which
// of those wanted him. These groups answer that first: a finished preview, a
// drafted brief and an open question are all "Waiting for you", and each says
// what it is waiting for.

import type { Outcome } from '$lib/daydream/outcomes';
import type { Tone } from '$lib/daydream/priority';
import { criterionResult, releaseBlocker, visibleDevelopmentStage, type DeliveryState } from '$lib/jkai/development';
import { previewAccess } from './preview-access';

export type DevelopGroup = 'waiting' | 'underway' | 'stopped' | 'done';

export const DEVELOP_GROUPS: ReadonlyArray<{ id: DevelopGroup; label: string; member: string }> = [
  { id: 'waiting', label: 'Waiting for you', member: 'Waiting for John' },
  { id: 'underway', label: 'Under way', member: 'Under way' },
  { id: 'stopped', label: 'Stopped', member: 'Stopped' },
  { id: 'done', label: 'Done', member: 'Done' },
];

export interface DevelopRow {
  buildId: string;
  title: string;
  area: string;
  group: DevelopGroup;
  /** What to do next where it waits on him; otherwise the state it is in. */
  step: string;
  tone: Tone;
  /** The question, the reason it stopped, or what the feature must respect. Empty for a member. */
  detail: string;
  updatedAt: string;
  checks: { met: number; total: number };
  round: { at: number; of: number } | null;
}

/** What daydream has had built. Owner only: every line names a note. */
export interface DaydreamBuilds {
  /** Shipped because a note asked for it, newest first. */
  built: Outcome[];
  /** Asked for by a note, and still open on the backlog. */
  open: number;
}

export interface DevelopSource {
  buildId: string;
  title: string | null;
  status: string;
  outcome: string | null;
  updatedAt: Date | string;
  state: DeliveryState;
}

type Step = Pick<DevelopRow, 'group' | 'step' | 'tone'>;

export function developStep(s: Pick<DevelopSource, 'status' | 'outcome' | 'state'>, now = Date.now()): Step {
  const { state, status } = s;
  const stage = visibleDevelopmentStage(state, status, s.outcome);
  const waiting = (step: string): Step => ({ group: 'waiting', step, tone: 'action' });
  const underway = (step: string): Step => ({ group: 'underway', step, tone: 'steady' });

  if (stage === 'deployed') return { group: 'done', step: 'Live', tone: 'good' };
  if (stage === 'pull request open') return state.release?.ci === 'failure' ? waiting('See why the checks failed') : underway('Waiting for the checks');
  if (stage === 'stopped') return { group: 'stopped', step: 'Stopped', tone: 'quiet' };
  if (stage === 'ended without a candidate') return { group: 'stopped', step: 'Ended with nothing to try', tone: 'quiet' };
  if (stage === 'needs input') return waiting('Answer its question');
  if (stage === 'failed') return { group: 'stopped', step: 'Failed', tone: 'urgent' };

  if (status === 'queued') return underway('Queued');
  if (status === 'running') return underway('Building');
  if (stage === 'integrating') return underway('Joining the batch');
  if (state.preview.status === 'starting') return underway('Preparing a preview');
  if (state.autopilot?.enabled && !state.autopilot.stopReason) return underway('On autopilot');

  if (state.acceptedAt || stage === 'accepted') return releaseBlocker(state) === null ? waiting('Release it') : { group: 'done', step: 'Accepted', tone: 'good' };
  if (!state.brief.acceptedAt) return waiting('Check the brief');
  if (state.preview.url) return waiting(previewAccess(state.preview.url, now).expired ? 'Refresh the preview' : 'Try it');
  if (state.candidate) return waiting('Prepare a preview');
  return waiting(state.session.id ? 'Carry on building' : 'Start the build');
}

const norm = (s: string) => s.trim().toLowerCase().replace(/[.\s]+$/, '');

/** The line under the title: whatever the title does not already say, most pressing first. */
export function developDetail(state: DeliveryState, title: string): string {
  const question = state.decisions.find((d) => !d.answer)?.question;
  const text =
    question ||
    (state.acceptedAt ? '' : state.autopilot?.stopReason) ||
    state.brief.constraints ||
    (norm(state.brief.outcome ?? '') !== norm(title) ? state.brief.outcome : '') ||
    '';
  const line = text.trim().replace(/\s+/g, ' ');
  return line.length > 240 ? `${line.slice(0, 239).trimEnd()}…` : line;
}

export function developRow(s: DevelopSource, now = Date.now()): DevelopRow {
  const title = s.title?.trim() || 'Untitled feature';
  const pilot = s.state.autopilot;
  return {
    buildId: s.buildId,
    title,
    area: s.state.area,
    ...developStep(s, now),
    detail: developDetail(s.state, title),
    updatedAt: new Date(s.updatedAt).toISOString(),
    checks: {
      met: s.state.criteria.filter((c) => criterionResult(c, s.state.candidate).verdict === 'passed').length,
      total: s.state.criteria.length,
    },
    round: pilot?.enabled && !pilot.stopReason ? { at: pilot.rounds, of: pilot.maxRounds } : null,
  };
}

/** The sentence under the page's title. */
export function developSentence(rows: ReadonlyArray<Pick<DevelopRow, 'group'>>, member = false): string {
  const n = (g: DevelopGroup) => rows.filter((r) => r.group === g).length;
  const waiting = n('waiting');
  const underway = n('underway');
  if (member) return `What jkai is building for this site. ${underway ? `${underway} under way.` : 'Nothing is being built right now.'}`;
  const first = waiting ? `${waiting} ${waiting === 1 ? 'build is' : 'builds are'} waiting for you.` : 'Nothing is waiting for you.';
  return underway ? `${first} ${underway} under way.` : first;
}
