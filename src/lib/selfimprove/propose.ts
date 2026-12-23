// src/lib/selfimprove/propose.ts
//
// PROPOSE phase — accepted backlog work goes to the builder that can build it.
//
// ── What changed, 2026-12-23 ─────────────────────────────────────────
//
// An accepted idea is no longer handed to the site's own builder. Five had been
// accepted and none reached the site: three belonged to another repository, one
// was waiting for an answer, and one built a preview that failed. It now waits
// in the Claude Code queue (`$lib/site-review/queue`), where it is worked in
// the repository it belongs to. This phase only counts what is waiting.
//
// ── And watches ─────────────────────────────────────────────────────────────
//
// The same phase also provisions monitors, which is what "watches, triggers
// and workflows" all reduce to here: `createMonitor` generates a scheduled
// workflow with a dedupe step and a notifier. It is one phase because it is
// one job — turning a queued idea into work something else does — and because
// a new `PhaseName` would leave every historical `improvement_runs` record
// with a hole the dashboards would have to special-case.
//
// ── Who is allowed to spend ───────────────────────────────────────────
//
// Only an item whose brief the owner ACCEPTED is picked (`isOwnerAccepted`).
// Picking first and checking second let untapped items hold every slot.

import { errMsg, WORK_CAPS, type BuildLanes, type RunAction } from './types';
import { isOwnerAccepted, listBacklog, markAttempt, pickWork } from './backlog';
import type { BacklogItemData } from './types';
import { renderBacklogBrief } from '$lib/jkai/development-brief';

/** The kinds that are repository work. `tool` and `source` joined `feature` when
 *  the toolsmith was retired (D3): a tool is repo code, built on a branch behind
 *  the gate, not authored unattended into the runtime. */
export const REPO_BUILD_KINDS: ReadonlyArray<BacklogItemData['kind']> = ['feature', 'tool', 'source'];

export interface ProposeOpts {
  lanes?: BuildLanes;
}

/** PROPOSE: turn accepted watches into monitors, and count what waits for Claude Code. */
export async function proposeFeatures(runId: string, opts: ProposeOpts = {}): Promise<RunAction[]> {
  const actions: RunAction[] = [];
  const lanes = opts.lanes ?? {};
  const backlog = await listBacklog();
  const tapped = backlog.filter(isOwnerAccepted);

  // ── Watches ───────────────────────────────────────────────────────────────
  const watchWork = pickWork(tapped, 'watch', WORK_CAPS.maxWatches);
  const untapped = pickWork(backlog.filter((i) => !isOwnerAccepted(i)), 'watch', Number.MAX_SAFE_INTEGER).length;
  if (untapped) actions.push({ kind: 'proposal', detail: `${untapped} watch(es) waiting for a tap — accept its brief in the backlog room` });
  for (const item of watchWork) {
    if (!lanes.createWatch) {
      actions.push({ kind: 'proposal', detail: `${item.slug}: no watch lane on this host` });
      continue;
    }
    try {
      const res = await lanes.createWatch({ description: renderBacklogBrief(item).slice(0, 1000) });
      await markAttempt(item, { status: 'shipped', runId });
      actions.push({
        kind: 'watch_created',
        detail: `${res.label} — for "${item.title}"`,
        story: {
          subject: item.title,
          driver: (item.grooming?.problem || item.detail).slice(0, 400),
          driverRef: item.slug,
          solution: `Generated a recurring monitor: ${res.label}.`,
          outcome: 'Runs on its schedule and notifies only when something is new.',
        },
      });
    } catch (err) {
      const reason = errMsg(err).slice(0, 300);
      await markAttempt(item, { status: 'open', error: reason, runId });
      actions.push({ kind: 'proposal', detail: `Watch for "${item.title}" failed: ${reason}` });
    }
  }

  // ── Repo changes wait for Claude Code ──────────────────────────────────
  const waiting = tapped.filter((i) => i.status === 'open' && !i.commissionId && REPO_BUILD_KINDS.includes(i.kind)).length;
  if (waiting) actions.push({ kind: 'proposal', detail: `${waiting} accepted idea(s) waiting for Claude Code` });
  return actions;
}
