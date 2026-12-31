import { invokeWorkflowRuntime } from './runtime-client';

/** Who asked for a change and why. Kept with the workflow, so a choice he made is not undone later. */
export interface ChangedBy {
  actor: 'owner' | 'jkai' | 'system';
  reason: string;
}

export interface BuildRequest {
  /** What was asked for, as near his words as there is. The result is judged against this. */
  request: string;
  /** How to build it, for the generator only. */
  guidance?: string;
  title?: string | null;
  cron?: string;
  defaultCron?: string;
  by: ChangedBy;
  background?: boolean;
}

export type BuildResult =
  | { status: 'building'; workflowId: string; slug: string }
  | { status: 'question'; question: string }
  | { status: 'nothing'; error: string }
  | {
      status: 'built';
      workflowId: string;
      slug: string;
      name: string;
      nodes: Array<{ id: string; type: string; label: string; config: Record<string, unknown> }>;
      verdict: { passed: boolean; on: boolean; words: string; timing: string; repairs: string[] };
    };

/** SR-Workflows builds it, tests it, compares it with the request, and switches it on only if it passes. */
export const buildWorkflow = (req: BuildRequest, emit?: (text: string) => void): Promise<BuildResult> =>
  invokeWorkflowRuntime<BuildResult>({ action: 'build', ...req }, emit);

/** The one way to change when a workflow runs, or to switch it on or off. */
export const setWorkflowSchedule = (
  workflowId: string,
  change: { cron?: string; timezone?: string; until?: string; enabled?: boolean },
  by: ChangedBy,
): Promise<unknown> => invokeWorkflowRuntime({ action: 'set_schedule', workflowId, change, by });

/** When a schedule row fires. The row is what runs, so it is asked before any copy of it. Older rows say `cron`. */
export const cronOf = (sched: { config: unknown } | null | undefined): string | null => {
  const cfg = (sched?.config ?? {}) as { expression?: unknown; cron?: unknown };
  return [cfg.expression, cfg.cron].find((c): c is string => typeof c === 'string' && !!c) ?? null;
};
