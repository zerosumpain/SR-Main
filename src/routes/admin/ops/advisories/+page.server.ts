/**
 * Owner-only (admin layout; deliberately absent from the showcase list in
 * `$lib/access/catalogue` — which versions the estate runs, and which of them
 * are vulnerable, is exactly what must not be public).
 *
 * The weekly advisory check ($lib/advisories): the latest run in full, the
 * ones before it as a line each, and a button to run it now.
 */
import { fail } from '@sveltejs/kit';
import type { Actions, PageServerLoad } from './$types';
import { isScanRunning, listAdvisoryRuns, runAdvisoryScan } from '$lib/advisories/scan.server';
import { ACCEPTED } from '$lib/advisories/accepted';

export const load: PageServerLoad = async () => {
  const runs = await listAdvisoryRuns(12).catch((err: unknown) => {
    console.error('[admin/advisories] could not list runs:', err instanceof Error ? err.message : err);
    return null;
  });
  const [latest, ...older] = runs ?? [];
  return {
    latest: latest ?? null,
    history: older.map((r) => ({
      id: r.id,
      startedAt: r.startedAt,
      trigger: r.trigger,
      status: r.status,
      counts: r.counts,
      newCount: r.newKeys.length,
      resolvedCount: r.resolvedKeys.length,
      total: r.findings.length,
    })),
    loadFailed: runs === null,
    running: isScanRunning(),
    acceptedCount: ACCEPTED.length,
  };
};

export const actions: Actions = {
  // Waits for the run (well under a minute) so the page reloads onto it.
  run: async () => {
    const run = await runAdvisoryScan('manual');
    if (run.status === 'failed') return fail(502, { error: run.error ?? 'the run failed' });
    return { ran: run.id };
  },
};
