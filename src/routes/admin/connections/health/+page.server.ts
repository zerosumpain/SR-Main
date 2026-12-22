import { getWhoopStatus } from '$lib/server/health-service';
import { db } from '$lib/db';
import { healthSyncState, healthSyncJobs } from '$lib/db/schema';
import { desc } from 'drizzle-orm';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ url }) => {
  // Null when SR-Health does not answer. This is the page for finding that out,
  // so it opens and says so rather than failing with it.
  const whoopConnected = await getWhoopStatus().then(
    (s) => s.connected,
    (err: unknown) => {
      console.error('[admin/health] Whoop status:', err instanceof Error ? err.message : err);
      return null;
    },
  );

  const [syncStates, recentJobs] = await Promise.all([
    db.select().from(healthSyncState),
    db.select().from(healthSyncJobs).orderBy(desc(healthSyncJobs.startedAt)).limit(10),
  ]);
  const connected = url.searchParams.get('connected');

  return {
    whoop: { connected: whoopConnected },
    syncStates: syncStates.map((s) => ({
      service: s.service,
      status: s.status,
      lastSyncAt: s.lastSyncAt,
      recordsSynced: s.recordsSynced,
      errorMessage: s.errorMessage,
    })),
    recentJobs,
    justConnected: connected,
  };
};
