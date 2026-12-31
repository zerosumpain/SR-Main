import { errMsg } from '$lib/daydream/types';
import type { ActivityHandler } from '../types';

/** Whether this process has picked up what the last one was in the middle of. */
let settledIn = false;

const counted = (n: number, what: string) => (n ? [`${n} ${n === 1 ? 'step' : 'steps'} ${what}`] : []);

/**
 * Carries on the plans he has said yes to (`$lib/brain/runner.server`). Code
 * decides what is due; a pass with nothing to do costs nothing and calls no
 * model. It keeps its own record of work, one run for each plan.
 */
export const jkaiPlans: ActivityHandler = {
  name: 'jkai-plans',
  description:
    'Carries on the plans you have said yes to, a step at a time, and looks afterwards that each thing really happened. A step that may or may not have happened stops the plan and is never tried again. Puts away offers nobody has answered in 14 days.',
  defaultCadenceSeconds: 60,
  defaultEnabled: true,
  defaultConfig: {},

  async run(ctx) {
    const { runDueSteps } = await import('$lib/brain/runner.server');
    try {
      if (!settledIn) {
        settledIn = true;
        const { wakeTheRest } = await import('$lib/brain/ambitions.server');
        await wakeTheRest();
      }
      const r = await runDueSteps(new Date(ctx.now));
      // A step of a note's proposal that he handed over, now that something has come of it.
      const { creditTaken } = await import('$lib/daydream/proposals/proposals.server');
      await creditTaken(new Date(ctx.now));
      const came = [...counted(r.done, 'done'), ...counted(r.waiting, 'waiting for you'), ...counted(r.failed, 'failed'), ...counted(r.unsure, 'unsure')];
      return came.length ? { outcome: 'ok', summary: came.join(' · ') } : { outcome: 'skipped', summary: 'nothing due' };
    } catch (err) {
      return { outcome: 'error', summary: errMsg(err).slice(0, 300) };
    }
  },
};
