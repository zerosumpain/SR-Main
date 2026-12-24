// The site's own house-keeping that wants its owner: a service that is down, a
// security advisory, somebody asking to join, a comment to publish, a fact check
// to decide. For the one list (`waiting.server.ts`) and the marks in the admin
// menu (`routes/admin/overview.server.ts`), in the same words. Stored readings
// from Main's own database: no provider is asked.
import { desc, gte } from 'drizzle-orm';
import { db } from '$lib/db';
import { dependencyStatusSamples } from '$lib/db/schema';
import { listAdvisoryRuns } from '$lib/advisories/scan.server';
import { commentStatusCounts } from '$lib/blog/comments.server';
import { needsYou, type NeedsRow, type Reads } from './site-needs';
import { loadHubCounts } from '$lib/daydream/hub-counts.server';
import { DEPENDENCIES, DEPENDENCY_POLL_INTERVAL_MS } from '$lib/dependencies/catalog';
import { listRequests } from '$lib/server/access-requests';

/** Services whose latest check was red. Older than three rounds is "not known", as the panel says. */
export async function services() {
  const rows = await db
    .selectDistinctOn([dependencyStatusSamples.dependencyId], { id: dependencyStatusSamples.dependencyId, status: dependencyStatusSamples.status })
    .from(dependencyStatusSamples)
    .where(gte(dependencyStatusSamples.checkedAt, new Date(Date.now() - 3 * DEPENDENCY_POLL_INTERVAL_MS)))
    .orderBy(dependencyStatusSamples.dependencyId, desc(dependencyStatusSamples.checkedAt));
  return { down: rows.filter((r) => r.status === 'red').map((r) => DEPENDENCIES.find((d) => d.id === r.id)?.label ?? r.id) };
}

export async function advisories() {
  const [run] = await listAdvisoryRuns(1);
  if (!run) return 'none' as const;
  return { critical: run.counts.critical, high: run.counts.high, at: run.startedAt, ok: run.status !== 'failed' };
}

export async function requests(): Promise<{ names: string[] }> {
  return { names: (await listRequests()).filter((r) => r.status === 'pending').map((r) => r.name || r.email) };
}

/** One of them, as the lines the admin overview has always given it. */
const lines = <K extends keyof Reads>(what: K, reading: Reads[K]): NeedsRow[] =>
  needsYou({ connections: null, services: null, workflows: null, advisories: null, requests: null, responses: null, daydreams: null, [what]: reading }).rows.filter((r) => !r.id.endsWith('-unread'));

/** Each stands alone, so one that cannot be read is named rather than missed. `rate` is left out: rating a note is not needed of him. */
export const SITE_NEEDS: [what: string, read: () => Promise<NeedsRow[]>][] = [
  ['the outside services', async () => lines('services', await services())],
  ['the security check', async () => lines('advisories', await advisories())],
  ['who is asking to join', async () => lines('requests', await requests())],
  ['the comments', async () => lines('responses', { held: (await commentStatusCounts()).held })],
  ['the fact checks', async () => lines('daydreams', { toRate: 0, checks: (await loadHubCounts()).checks.waiting })],
];
