import { runScheduledAdvisoryScan } from '$lib/advisories/scan.server';
import { SCHEDULE_WINDOW } from '$lib/advisories/types';
import type { ActivityHandler } from '../types';

/**
 * The weekly advisory check ($lib/advisories). A seven-day cadence in a window
 * that opens at 06:00 London, an hour after the hosts' 05:15 UTC inventory
 * timers. The heartbeat has no day-of-week, so "weekly" is the cadence floor:
 * a skip reschedules to the next window opening, never earlier.
 *
 * No idle gate: the run is network-bound (GitHub, OSV, nodejs.org,
 * postgresql.org, the three vitals agents) and takes well under a minute.
 */
export const securityAdvisories: ActivityHandler = {
  name: 'security-advisories',
  description:
    'Weekly: matches what the estate runs (three hosts’ inventories and every app’s npm lockfile) against OSV, Node and PostgreSQL security releases and upstream repo advisories; stores the run at /admin/access/security?tab=advisories and sends the owner a summary. Kill switch: security.advisories.enabled.',
  defaultCadenceSeconds: 7 * 86_400,
  defaultEnabled: true,
  defaultActiveHours: { ...SCHEDULE_WINDOW },
  defaultConfig: {},

  async run() {
    try {
      const result = await runScheduledAdvisoryScan();
      if (!result.ran) return { outcome: 'skipped', summary: result.reason };
      const { run } = result;
      return {
        outcome: run.status === 'failed' ? 'error' : 'ok',
        summary: `${run.status}: ${run.findings.length} findings (${run.counts.critical} critical, ${run.counts.high} high open), ${run.newKeys.length} new`,
        details: { runId: run.id, status: run.status, counts: run.counts, newKeys: run.newKeys.length },
      };
    } catch (err) {
      return { outcome: 'error', summary: (err instanceof Error ? err.message : String(err)).slice(0, 200) };
    }
  },
};
