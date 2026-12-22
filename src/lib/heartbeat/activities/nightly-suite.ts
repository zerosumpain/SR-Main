import { isProductionHost } from '$lib/advisories/scan.server';
import { githubConfigured } from '$lib/github/issues';
import { latestNightlyRun } from '$lib/github/nightly-suite';
import { notifyOwner } from '$lib/server/notify';
import type { ActivityHandler } from '../types';

/**
 * Tell the owner when the nightly test suite is red, every morning until it is
 * green again. Until 2026-12-22 the only signal was a comment on a GitHub issue,
 * and the suite failed 41 runs in a row without anybody noticing.
 *
 * Repeating daily is the point, so the dedupe key is the day, not the run.
 */
export const nightlySuite: ActivityHandler = {
  name: 'nightly-suite',
  description: 'Daily: reads the latest nightly test run on GitHub and tells the owner, on the Deploys channel, while it is failing.',
  defaultCadenceSeconds: 86_400,
  defaultEnabled: true,
  defaultActiveHours: { start: '08:00', end: '08:55', tz: 'Europe/London' },
  defaultConfig: {},

  async run(ctx) {
    if (!isProductionHost()) return { outcome: 'skipped', summary: 'host is homeserv — production only' };
    if (!githubConfigured()) return { outcome: 'skipped', summary: 'no GitHub token on this host' };
    try {
      const run = await latestNightlyRun();
      if (!run) return { outcome: 'skipped', summary: 'no finished nightly run' };
      if (run.conclusion === 'success') return { outcome: 'ok', summary: 'the latest nightly passed', details: { runId: run.id } };
      const { raised } = await notifyOwner({
        category: 'deploy',
        title: 'The nightly test suite is failing',
        body: 'The latest full test run on master did not pass. This repeats each morning until one does.',
        url: run.url,
        severity: 'warn',
        dedupeKey: `nightly-suite:${new Date(ctx.now).toISOString().slice(0, 10)}`,
        minIntervalSeconds: 12 * 60 * 60,
      });
      return { outcome: 'ok', summary: `the latest nightly: ${run.conclusion}${raised ? ', owner told' : ''}`, details: { runId: run.id, raised } };
    } catch (err) {
      return { outcome: 'error', summary: (err instanceof Error ? err.message : String(err)).slice(0, 200) };
    }
  },
};
