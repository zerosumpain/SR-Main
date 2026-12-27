import { getSetting } from '$lib/server/models/settings';
import { postToExtracted } from '$lib/server/extracted-app';
import { quotaGuard } from '$lib/daydream/budget';
import { resolveDaydreamModel } from '$lib/daydream/model';
import { SETTINGS_ENABLED_KEY, errMsg } from '$lib/daydream/types';
import type { ActivityHandler } from '../types';

const NAME = 'daydream-mull';

/**
 * Goes back to a question he asked jkai (John, 2026-12-27: jkai answers, and
 * daydream goes on looking for other solutions). SR-Jkai-Core reads a chat once
 * it is quiet, keeps the question, picks which is due and from which side, and
 * puts anything better in the same chat with a notification. This only says when
 * there is room: daydream's hours, pause and allowance are here.
 *
 * The calls are made in Core under this name, so they come out of daydream's
 * allowance (`SPENDING_ACTIONS`).
 */
export const daydreamMull: ActivityHandler = {
  name: NAME,
  description:
    'Goes back to a question the owner asked jkai and looks for a better answer than the one he was given, from another side each time, at most twice a day. Anything better goes into the chat it started in, with a notification. Spends against the Codex caps.',
  defaultCadenceSeconds: 30 * 60,
  defaultEnabled: true,
  defaultActiveHours: { start: '07:00', end: '21:30', tz: 'Europe/London' },
  defaultConfig: {},

  async run(ctx) {
    const now = new Date(ctx.now);
    if ((await getSetting<boolean>(SETTINGS_ENABLED_KEY)) === false) return { outcome: 'skipped', summary: 'daydreaming disabled' };
    try {
      const model = await resolveDaydreamModel();
      const verdict = await quotaGuard({ action: NAME, isCodexModel: model.provider === 'codex', now }).check();
      if (!verdict.allowed) return { outcome: 'skipped', summary: `budget: ${verdict.reason}` };
      const came = await postToExtracted<{ began: boolean; what: string }>('jkai-core', '/api/jkai/service/think', { mull: true }, { timeoutMs: 8_000 });
      // His question stays in his chat: a pulse only says that one was begun.
      return came.began ? { outcome: 'ok', summary: 'another look at a question from a chat begun' } : { outcome: 'skipped', summary: came.what.slice(0, 120) };
    } catch (err) {
      return { outcome: 'error', summary: errMsg(err).slice(0, 300) };
    }
  },
};
