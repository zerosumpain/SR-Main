import os from 'node:os';
import type { ActivityHandler } from '../types';

const NAME = 'research-steps';
/** No new step starts after this. One in hand finishes. */
const START_FOR_MS = 45_000;
const LANES = 3;
/** Writing an answer can be two long model calls. The lease is renewed while it runs. */
const STEP_MS = 180_000;

/**
 * Do the research steps that are due.
 *
 * A run is a list of small steps in the database ($lib/research/README.md).
 * Each tick starts the rounds that are due, honours a stop or a pause, does
 * steps for about 45 seconds, and tells the owner what is worth telling.
 *
 * A step that fails is recorded on the step and in its run. The outcome here is
 * `error` only when the database itself fails, because a run of errors pauses
 * the activity, and one bad page must not stop every run.
 */
export const researchSteps: ActivityHandler = {
  name: NAME,
  description:
    'Works through research runs one small step at a time: planning, searching free sources, reading pages, comparing findings and writing answers. Each run has its own ceiling on paid searches and model calls.',
  defaultCadenceSeconds: 30,
  defaultEnabled: true,
  defaultConfig: {},

  async run(ctx) {
    // Prod only, as wishlist-sweep: a test run on homeserv must not spend, or message the owner's phone.
    if (os.hostname() === 'homeserv' && process.env.RESEARCH_ALLOW_DEV !== '1') {
      return { outcome: 'skipped', summary: 'host is homeserv: research runs on prod only' };
    }
    // Loaded on the first tick, not with the registry, which is read in many places.
    const [{ tend }, { drain }, { HANDLERS }, { queueDueWatches }, { tellOwner }] = await Promise.all([
      import('$lib/research/steps/tend.server'),
      import('$lib/research/drain.server'),
      import('$lib/research/steps/index.server'),
      import('$lib/research/watch.server'),
      import('$lib/research/steps/tell.server'),
    ]);
    const now = new Date(ctx.now);
    const tended = await tend(now);
    const troubles: string[] = [];
    const quietly = async <T>(what: string, work: () => Promise<T>): Promise<T | null> => {
      try {
        return await work();
      } catch (err) {
        console.error(`[research] ${what}:`, err instanceof Error ? err.message : err);
        troubles.push(what);
        return null;
      }
    };
    const watches = await quietly('watched pages not queued', () => queueDueWatches(now));
    const steps = await drain(HANDLERS, { startFor: START_FOR_MS, lanes: LANES, stepMs: STEP_MS });
    const told = await quietly('owner not told', () => tellOwner(new Date()));

    const did = steps.done + steps.failed + steps.released;
    const parts = [
      did ? `${steps.done} steps done` : '',
      steps.failed ? `${steps.failed} failed` : '',
      steps.released ? `${steps.released} waiting for tomorrow's allowance` : '',
      tended.woken ? `${tended.woken} runs woken` : '',
      tended.closing ? `${tended.closing} closing` : '',
      tended.rescued ? `${tended.rescued} picked up again` : '',
      watches ? `${watches} page checks queued` : '',
      ...troubles,
    ].filter(Boolean);
    return { outcome: 'ok', summary: parts.join(' · ').slice(0, 200) || 'nothing due', details: { steps, tended, watches, told } };
  },
};
