import type { ActivityHandler } from '../types';

const NAME = 'research-watch';

/**
 * Queue a check for each watched page that is due.
 *
 * Only queues: the `research-steps` activity does the reading, so this is quick
 * however many pages are watched. Each watch keeps its own gap.
 */
export const researchWatch: ActivityHandler = {
  name: NAME,
  description: 'Queues a check for every watched research page that is due. The reading is done by the research steps; no model call here.',
  defaultCadenceSeconds: 15 * 60,
  defaultEnabled: true,
  defaultConfig: {},

  async run(ctx) {
    // Loaded on the first tick, not with the registry: it reaches the page reader and the models.
    const { queueDueWatches } = await import('$lib/research/watch.server');
    const queued = await queueDueWatches(new Date(ctx.now));
    return { outcome: 'ok', summary: queued ? `queued ${queued} page checks` : 'nothing due' };
  },
};
