// Background jobs that stopped themselves after repeated failures. Their feeds
// go quietly out of date, so chat's `connector_status` names them beside the
// connections.
import { and, desc, eq } from 'drizzle-orm';
import { db } from '$lib/db';
import { heartbeatActions } from '$lib/db/schema';

export async function listPausedJobs() {
  const rows = await db
    .select({ name: heartbeatActions.name, lastRunAt: heartbeatActions.lastRunAt, lastError: heartbeatActions.lastError })
    .from(heartbeatActions)
    .where(and(eq(heartbeatActions.status, 'paused'), eq(heartbeatActions.kind, 'system-scan')))
    .orderBy(desc(heartbeatActions.lastRunAt))
    .limit(20);
  return rows.map((r) => ({ name: r.name, lastRan: r.lastRunAt?.toISOString() ?? null, lastError: r.lastError?.slice(0, 200) ?? null, resumeAt: '/admin/ops/live' }));
}
