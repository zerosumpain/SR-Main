import { and, desc, inArray, sql } from 'drizzle-orm';
import { db } from '$lib/db';
import { orchestratorChats } from '$lib/db/schema';

export interface BuildProgress {
  building: boolean;
  /** Why it was left off, or the question it is waiting on. */
  problem: string | null;
}

/** As SR-Workflows reads it: a build runs in one process, so one this old has stopped. */
const STALE_MS = 20 * 60 * 1000;

export function progressOf(marker: { status?: unknown; error?: unknown; question?: unknown } | null | undefined, at: Date, now = Date.now()): BuildProgress {
  const stale = now - at.getTime() > STALE_MS;
  if (marker?.status === 'building') return stale ? { building: false, problem: 'The build stopped before it finished.' } : { building: true, problem: null };
  if (marker?.status === 'needs_input') return { building: false, problem: `It has a question first: ${String(marker.question ?? 'open its workflow to see it')}` };
  if (marker?.status === 'failed') return { building: false, problem: typeof marker.error === 'string' && marker.error ? marker.error : 'The build failed.' };
  return { building: false, problem: null };
}

/** How the latest build of each workflow stands, from the marker SR-Workflows writes in its chat. */
export async function buildStates(workflowIds: string[]): Promise<Map<string, BuildProgress>> {
  if (!workflowIds.length) return new Map();
  const c = orchestratorChats;
  const rows = await db
    .selectDistinctOn([c.workflowId], { workflowId: c.workflowId, metadata: c.metadata, createdAt: c.createdAt })
    .from(c)
    .where(and(inArray(c.workflowId, workflowIds), sql`${c.metadata} -> 'nativeBuild' IS NOT NULL`))
    .orderBy(c.workflowId, desc(c.createdAt));
  return new Map(rows.flatMap((r) => (r.workflowId ? [[r.workflowId, progressOf((r.metadata as { nativeBuild?: object } | null)?.nativeBuild, r.createdAt)] as const] : [])));
}
