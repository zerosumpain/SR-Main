import { quotaGuard } from '$lib/daydream/budget';
import type { ActivityHandler } from '../types';
import { startedSomething } from '$lib/context/activity';

const NAME = 'home-check';

/**
 * jkai's look at the home pages, once an hour (John, 2026-12-27): what each new
 * diary entry means for the forecast, and whether what the pages say squares with
 * what it knows. Only what is new or has changed is asked about, so a quiet
 * hour is one small call or none. Outside the 2am build it reads what that left.
 *
 * It does not wait for him to be idle: it is seconds of work, and the pages it
 * checks are the ones he opens. It keeps to the same Codex caps as the daydreams.
 */
export const homeCheck: ActivityHandler = {
  name: NAME,
  description:
    'jkai reads the family diary for the forecast (noise left out, school holidays, who is away, off work or due somewhere) and checks what every page under /home says against its memories, the diary and the other pages. What is plainly wrong is left out of the pages, doubts are marked, and the owner has the last word. Hourly, only what has changed. Spends against the Codex caps.',
  defaultCadenceSeconds: 60 * 60,
  defaultEnabled: true,
  defaultActiveHours: { start: '05:30', end: '23:30', tz: 'Europe/London' },
  defaultConfig: {},

  async run(ctx) {
    const now = new Date(ctx.now);
    const { resolveHomeCheckModel } = await import('$lib/server/models/workload-settings');
    const model = await resolveHomeCheckModel();
    const guard = quotaGuard({ action: NAME, isCodexModel: model.provider === 'codex', now });
    const verdict = await guard.check();
    if (!verdict.allowed) return { outcome: 'skipped', summary: `budget: ${verdict.reason}`, details: { budget: verdict.status } };
    await guard.begin();
    await startedSomething();
    const { runHomeCheck } = await import('$lib/home-check/run.server');
    const r = await runHomeCheck(now);
    const quota = await guard.end();
    return {
      outcome: r.error && !r.diary.asked && !r.claims.asked ? 'error' : 'ok',
      summary: [
        `diary: ${r.diary.asked} read of ${r.diary.entries}${r.diary.waiting ? `, ${r.diary.waiting} to go` : ''}${r.diary.changed ? ', forecast changed' : ''}`,
        `pages: ${r.claims.asked} checked of ${r.claims.total}${r.claims.waiting ? `, ${r.claims.waiting} to go` : ''} · ${r.claims.held} left out · ${r.claims.doubted} in doubt`,
        ...(r.missing.length ? [`not read: ${r.missing.length}`] : []), ...(r.error ? [`error: ${r.error}`] : []),
      ].join(' · ').slice(0, 200),
      // Load-bearing: budget.ts reads `quota` back.
      details: { quota, ...r },
    };
  },
};
