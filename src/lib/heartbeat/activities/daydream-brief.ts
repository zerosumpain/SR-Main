import { quotaGuard } from '$lib/daydream/budget';
import { resolveDaydreamModel } from '$lib/daydream/model';
import { SETTINGS_ENABLED_KEY } from '$lib/daydream/types';
import { getSetting } from '$lib/server/models/settings';
import { loadBriefs, makeBrief, saveBrief } from '$lib/today/brief.server';
import { londonDay } from '$lib/today/needs-state';
import type { ActivityHandler } from '../types';
import { startedSomething } from '$lib/context/activity';

const NAME = 'daydream-brief';

/**
 * What today comes down to (`$lib/today/brief.ts`), decided before the morning
 * message goes at 07:00 and carried by it. Once a day. When the model gives no
 * answer that stands up, the next wake tries again and the plain version is kept
 * meanwhile, so the message is never without one.
 *
 * Spends the same Codex caps as the think loop: in `SPENDING_ACTIONS`, and
 * `details.quota` below is load-bearing.
 */
export const daydreamBrief: ActivityHandler = {
  name: NAME,
  description:
    'Decides what today comes down to before the 07:00 morning message: weighs everything waiting for you, what daydream noticed and what is in your diary, and picks at most three things with why and what to do. No notification of its own. Spends against the Codex caps.',
  defaultCadenceSeconds: 10 * 60,
  defaultEnabled: true,
  defaultActiveHours: { start: '06:25', end: '06:58', tz: 'Europe/London' },
  defaultConfig: {},

  async run(ctx) {
    const now = new Date(ctx.now);
    if ((await getSetting<boolean>(SETTINGS_ENABLED_KEY)) === false) return { outcome: 'skipped', summary: 'daydreaming disabled' };
    const kept = (await loadBriefs()).find((b) => b.day === londonDay(now));
    if (!ctx.asked && kept?.written === 'jkai') return { outcome: 'skipped', summary: 'today’s brief is made' };

    const model = await resolveDaydreamModel();
    const guard = quotaGuard({ action: NAME, isCodexModel: model.provider === 'codex', now });
    const verdict = await guard.check();
    // Out of allowance still leaves him a brief, in the cards' own words.
    if (!verdict.allowed && kept) return { outcome: 'skipped', summary: `budget: ${verdict.reason}` };
    await guard.begin();
    await startedSomething();
    const { brief, tokens } = await makeBrief({ now, model: verdict.allowed ? model : null });
    const quota = await guard.end();
    // One asked for again must not lose a reasoned one to a model that did not answer.
    if (!(kept?.written === 'jkai' && brief.written === 'code')) await saveBrief(brief);
    const n = brief.matters.length;
    return {
      outcome: verdict.allowed && brief.written === 'code' ? 'error' : 'ok',
      // Counts only: this line is read on pages other people can be shown.
      summary: `${brief.weighed.length} weighed, ${n || 'none'} for today${brief.written === 'code' ? ', in their own words: no answer from the model' : ''}`,
      details: { quota, model: model.modelId, tokens, matters: n, written: brief.written, refused: brief.refused.length, missing: brief.missing.length },
    };
  },
};
