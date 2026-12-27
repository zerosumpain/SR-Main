// codegraph.ts — what the study still says about Codegraph, the build's old memory.
//
// The feature is gone, so there is nothing left to import. These are the few facts the
// pages draw, pinned as they stood on the day it was retired.

export const CODEGRAPH_RETIRED =
  'Codegraph was retired in December 2026, because its reader, the site’s own builder, had gone.';

/** How many lessons it held when it was retired. */
export const LESSONS_HELD = 801;

export const EDGE_KINDS = ['co_change', 'needs_context', 'gated_by', 'imports', 'fixed_by', 'tests', 'references'] as const;

/** The names a failed check was filed under. */
export const GATE_NAMES = ['vitest', 'typecheck', 'svelte-check', 'build', 'lint', 'gate', 'cmd'] as const;
export type GateName = (typeof GATE_NAMES)[number];

/** How much a lesson counted for, by how the build it came from ended. */
export const VERDICTS = [
  { id: 'verified', weight: 1 },
  { id: 'landed', weight: 0.75 },
  { id: 'unverified', weight: 0.5 },
  { id: 'repaired', weight: 0.4 },
  { id: 'abandoned', weight: 0.2 },
] as const;

export const LIMITS = { maxHops: 2, maxLimit: 10, maxBudget: 8000, defaultBudget: 5000, evidenceMaturity: 25 } as const;
