import { getSetting } from '$lib/server/models/settings';
import { quotaGuard } from '$lib/daydream/budget';
import { resolveDaydreamModel } from '$lib/daydream/model';
import { nextLead } from '$lib/daydream/proposals/proposal';
import { SETTINGS_ENABLED_KEY, errMsg } from '$lib/daydream/types';
import type { ActivityHandler } from '../types';
import { startedSomething } from '$lib/context/activity';

const NAME = 'daydream-propose';

/**
 * Thinks the best leads through (John, 2026-12-27: "not just a correlation, a
 * truly reasoned proposal"). The thinking is done by SR-Jkai-Core's engine, the
 * one behind jkai's long answers; this looks in on it, turns a finished run into
 * the note's proposal, and hands the next lead over. One at a time.
 *
 * What he asked for goes first and is not counted against the day's number. The
 * calls are made in Core under `daydream-proposal`, so they come out of
 * daydream's own allowance (`SPENDING_ACTIONS`).
 */
export const daydreamPropose: ActivityHandler = {
  name: NAME,
  description:
    'Thinks the best leads of the day through with the engine behind jkai’s long answers: finds the real question, sends helpers to look things up, drafts, has the draft attacked, and settles on a proposal or on leaving it. A few a day, set on the Daydream page, and any the owner asks for. Spends against the Codex caps.',
  defaultCadenceSeconds: 120,
  defaultEnabled: true,
  defaultActiveHours: { start: '06:30', end: '22:30', tz: 'Europe/London' },
  defaultConfig: {},

  async run(ctx) {
    const now = new Date(ctx.now);
    if ((await getSetting<boolean>(SETTINGS_ENABLED_KEY)) === false) return { outcome: 'skipped', summary: 'daydreaming disabled' };
    const { begin, begunSince, loadLeads, loadPerDay, lookIn, toLead } = await import('$lib/daydream/proposals/proposals.server');
    try {
      const rows = await loadLeads(now);
      const leads = rows.map((r) => toLead(r, now));
      const came: string[] = [];
      let going = 0;
      for (const lead of leads.filter((l) => l.thinking?.state === 'thinking')) {
        const r = await lookIn(rows.find((x) => x.id === lead.id)!, now);
        if (r.came === 'going') going++;
        else came.push(r.came === 'ready' ? `1 proposal ready${r.rang ? ', sent' : ''}` : r.came === 'left' ? '1 thought through and left' : r.came === 'failed' ? '1 could not finish' : '1 called off');
      }
      if (going) return came.length ? { outcome: 'ok', summary: [...came, 'another under way'].join(' · ') } : { outcome: 'skipped', summary: 'one is being thought through' };

      const [perDay, { today: begun }] = await Promise.all([loadPerDay(), begunSince(now, now)]);
      const next = nextLead(leads, now, begun < perDay);
      if (!next) return came.length ? { outcome: 'ok', summary: came.join(' · ') } : { outcome: 'skipped', summary: begun >= perDay ? `the day's ${perDay} are done` : 'no lead worth it just now' };

      const model = await resolveDaydreamModel();
      const verdict = await quotaGuard({ action: NAME, isCodexModel: model.provider === 'codex', now }).check();
      if (!verdict.allowed) return { outcome: came.length ? 'ok' : 'skipped', summary: [...came, `budget: ${verdict.reason}`].join(' · ') };
      await startedSomething();
      await begin(rows.find((x) => x.id === next.id)!, now);
      return { outcome: 'ok', summary: [...came, next.thinking ? '1 begun, as he asked' : `1 begun, ${begun + 1} of ${perDay} today`].join(' · '), details: { thoughtId: next.id } };
    } catch (err) {
      return { outcome: 'error', summary: errMsg(err).slice(0, 300) };
    }
  },
};
