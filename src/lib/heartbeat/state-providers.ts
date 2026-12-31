import { db } from '$lib/db';
import { sayDay, viewStatus } from '$lib/research/view.server';
import { researchSessions, workflowRuns, workflows, nodeExecutions } from '$lib/db/schema';
import { eq, desc } from 'drizzle-orm';

/**
 * Pluggable per-task-kind state providers. Each entry is responsible for:
 *   1. fetching the live row(s) for the given task id
 *   2. formatting a system-context block the heartbeat engine prepends
 *      to the LLM prompt on each tick
 *   3. signalling whether the task has reached a terminal state — the
 *      engine uses this so the LLM doesn't have to guess
 *
 * Adding a new kind:
 *   - declare `producesLongRunningTask: { kind: 'foo', idPath: '...' }`
 *     on the tool that creates it (in src/lib/tools/tools/*)
 *   - add an entry here mapping that kind to a fetch+format function
 *
 * No other code change is needed — the auto-register wrapper and the
 * heartbeat targeted runner both look up by kind.
 */

export interface TaskStateSnapshot {
  /** Markdown-ish block to prepend to the heartbeat prompt. */
  contextBlock: string;
  /** True when the task has settled — engine signals the LLM to reply DONE. */
  terminal: boolean;
  /** Optional one-liner the engine can use as the pulse summary. */
  summary?: string;
}

export type TaskStateProvider = (taskId: string) => Promise<TaskStateSnapshot | null>;

/**
 * What a watch says about a run, and whether it is done watching. A standing run
 * resting between rounds has given its answer, so the watch ends there: what
 * changes later reaches the owner as a research notification.
 */
const RESEARCH_WORDS: Record<string, { words: string; done: boolean }> = {
  draft: { words: 'waiting to start', done: false },
  working: { words: 'working', done: false },
  paused: { words: 'paused', done: false },
  resting: { words: 'it has an answer and will look again', done: true },
  complete: { words: 'finished', done: true },
  partial: { words: 'finished, with something missing', done: true },
  failed: { words: 'did not finish', done: true },
  cancelled: { words: 'stopped', done: true },
};
const TERMINAL_RUN_STATUSES = new Set(['completed', 'failed', 'cancelled']);

const providers: Record<string, TaskStateProvider> = {
  research: async (taskId) => {
    const [r] = await db.select().from(researchSessions).where(eq(researchSessions.id, taskId)).limit(1);
    if (!r) return { contextBlock: `(research ${taskId} not found)`, terminal: true };
    const status = r.status === 'completed' ? 'complete' : viewStatus(r.status);
    const said = RESEARCH_WORDS[status] ?? { words: status, done: false };
    const again = status === 'resting' && r.nextRoundAt && r.nextRoundAt > new Date() ? ` on ${sayDay(r.nextRoundAt)}` : '';
    const topic = r.topic.length > 90 ? `${r.topic.slice(0, 89).trimEnd()}…` : r.topic;
    return {
      contextBlock: [
        `LATEST RESEARCH STATE`,
        `  id:      ${r.id}`,
        `  status:  ${status}`,
        `  topic:   ${topic}`,
        `  page:    /research/${r.id}`,
      ].join('\n'),
      terminal: said.done,
      summary: `"${topic}": ${said.words}${again}. /research/${r.id}`,
    };
  },

  workflow_run: async (taskId) => {
    const [run] = await db.select().from(workflowRuns).where(eq(workflowRuns.id, taskId)).limit(1);
    if (!run) return { contextBlock: `(workflow run ${taskId} not found)`, terminal: true };
    const [wf] = run.workflowId
      ? await db.select({ name: workflows.name }).from(workflows).where(eq(workflows.id, run.workflowId)).limit(1)
      : [{ name: '(unknown)' }];
    const recentNodes = await db
      .select({ nodeId: nodeExecutions.nodeId, status: nodeExecutions.status, completedAt: nodeExecutions.completedAt, error: nodeExecutions.error })
      .from(nodeExecutions)
      .where(eq(nodeExecutions.runId, taskId))
      .orderBy(desc(nodeExecutions.startedAt))
      .limit(8);
    const lines = [
      `LATEST WORKFLOW RUN STATE`,
      `  run id:      ${run.id}`,
      `  workflow:    ${wf?.name ?? run.workflowId}`,
      `  status:      ${run.status}`,
      `  trigger:     ${run.trigger}`,
      `  started:     ${run.startedAt}`,
      `  heartbeat:   ${run.heartbeatAt ?? '—'}`,
      run.completedAt ? `  completed:   ${run.completedAt}` : '',
      run.error ? `  error:       ${run.error.slice(0, 200)}` : '',
      `  nodes (latest 8):`,
      ...recentNodes.map((n) => `    - ${n.nodeId}  ${n.status}${n.error ? `  ERR: ${n.error.slice(0, 80)}` : ''}`),
    ].filter(Boolean);
    return {
      contextBlock: lines.join('\n'),
      terminal: TERMINAL_RUN_STATUSES.has(run.status),
      summary: `${wf?.name ?? 'workflow'} run — ${run.status}`,
    };
  },
};

export function getTaskStateProvider(kind: string): TaskStateProvider | null {
  return providers[kind] ?? null;
}

