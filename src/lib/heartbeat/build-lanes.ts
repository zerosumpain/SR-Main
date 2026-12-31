// src/lib/heartbeat/build-lanes.ts
//
// The one thing the self-improvement run can set going by itself: a watch. It
// turns a description into a scheduled workflow with a dedupe step and a
// notifier. Anything that needs code waits in Claude Code's queue instead.
//
// It lives here because `$lib/heartbeat -> $lib/monitors` is a one-way edge.
// The contract is `BuildLanes` in `$lib/selfimprove/types`, so a test can hand
// the run a fake.

import type { BuildLanes } from '$lib/selfimprove/types';

export type { BuildLanes, LaneResult } from '$lib/selfimprove/types';

/** Imported lazily: most processes that load this never run an improvement. */
export function liveBuildLanes(): BuildLanes {
  return {
    async createWatch({ description }) {
      const { createMonitor } = await import('$lib/monitors/monitors.server');
      // No cron: the generator reads a cadence out of the description when one
      // is stated, and falls back to every six hours when it is not. Passing a
      // guess here would override an explicit "every morning".
      const marker = await createMonitor(description, undefined, { by: { actor: 'jkai', reason: 'From an idea he accepted.' } });
      return { ref: `monitor:${marker.workflowId}`, label: marker.on ? `watch “${marker.slug}” on ${marker.cron}` : `watch “${marker.slug}”, left switched off: ${marker.words.slice(0, 200)}` };
    },
  };
}
