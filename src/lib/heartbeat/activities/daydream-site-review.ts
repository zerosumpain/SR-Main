import { getSetting } from '$lib/server/models/settings';
import { quotaGuard } from '$lib/daydream/budget';
import { resolveDaydreamModel } from '$lib/daydream/model';
import { SETTINGS_ENABLED_KEY, errMsg } from '$lib/daydream/types';
import type { ActivityHandler } from '../types';
import { startedSomething } from '$lib/context/activity';

const NAME = 'daydream-site-review';

/**
 * The site review: one surface a day, looked at properly.
 *
 * Code counts what every page, app and service has been like for thirty days
 * (`$lib/site-review/signals`); one model reads that surface's code and proposes
 * at most three changes; a second tries to kill them; the best survivor becomes
 * a note with "Build it" on the front page. It never rings.
 *
 * Before the review, with no model: anything he accepted whose pull request has
 * shipped is marked live. After it: one change that has been live for thirty
 * days is judged against the number it promised.
 *
 * Spends the same Codex caps as the think loop: in `SPENDING_ACTIONS`, and
 * `details.quota` below is load-bearing.
 */
export const daydreamSiteReview: ActivityHandler = {
  name: NAME,
  description: 'One surface of the site a day: its visits, requests, failures and code are reviewed for a change worth making, a second model tries to reject it, and the best survivor waits on the front page. Also notices when accepted work goes live, and thirty days later checks whether it worked.',
  defaultCadenceSeconds: 2 * 60 * 60,
  defaultEnabled: true,
  // Early, so the day's idea is there with the morning briefing.
  defaultActiveHours: { start: '05:00', end: '12:00', tz: 'Europe/London' },
  defaultConfig: {},

  async run(ctx) {
    const now = new Date(ctx.now);
    if ((await getSetting<boolean>(SETTINGS_ENABLED_KEY)) === false) return { outcome: 'skipped', summary: 'daydreaming disabled' };
    const { letGo, loadReviewState, reviewedToday, runSiteReview, checkOneShipped } = await import('$lib/site-review/review.server');
    const { noticeShipped } = await import('$lib/site-review/queue.server');

    const live = await noticeShipped(now).catch((err) => {
      console.error(`[site-review] shipped work not noticed: ${errMsg(err)}`);
      return [] as string[];
    });
    await letGo(now).catch((err) => console.error(`[site-review] unanswered ideas not filed: ${errMsg(err)}`));
    const liveBit = live.length ? ` · now live: ${live.join(', ')}` : '';
    if (reviewedToday(await loadReviewState(), now)) return { outcome: 'skipped', summary: `today's review is done${liveBit}` };

    const model = await resolveDaydreamModel();
    const guard = quotaGuard({ action: NAME, isCodexModel: model.provider === 'codex', now });
    const verdict = await guard.check();
    if (!verdict.allowed) return { outcome: 'skipped', summary: `budget: ${verdict.reason}${liveBit}`, details: { budget: verdict.status } };

    await guard.begin();
    await startedSomething();
    let result;
    let checked: string | null = null;
    try {
      result = await runSiteReview({ now });
      checked = await checkOneShipped(now).catch((err) => {
        console.error(`[site-review] thirty-day check failed: ${errMsg(err)}`);
        return null;
      });
    } catch (err) {
      return { outcome: 'error', summary: errMsg(err), details: { quota: await guard.end() } };
    }
    const quota = await guard.end();
    if (result.skipped) return { outcome: 'skipped', summary: `${result.skipped}${liveBit}`, details: { quota } };
    const run = result.run!;
    const shown = run.ideas.find((i) => i.shown);
    return {
      outcome: run.error ? 'error' : 'ok',
      summary: [`${run.title}: ${shown ? `“${shown.title}”` : run.ideas.length ? `${run.ideas.length} rejected` : 'nothing worth proposing'}`, ...(run.dropped ? [`${run.dropped} incomplete`] : []), ...(checked ? [`checked ${checked}`] : []), ...(run.error ? [`error: ${run.error}`] : [])].join(' · ') + liveBit,
      details: { quota, model: model.modelId, ...run, toolCalls: result.toolCalls },
    };
  },
};
