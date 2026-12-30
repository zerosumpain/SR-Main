import type { ActivityHandler } from '../types';

/**
 * Leaves SR-Jkai-Core a copy of the trips, recordings, routes and projects, so
 * the one search over everything has them too. Core's database role cannot read
 * those tables. A handful of small rows, no model.
 */
export const siteThings: ActivityHandler = {
  name: 'site-things',
  description: 'Puts the trips, recordings, planned routes and projects where the site-wide search and Connections can read them, every quarter of an hour. No LLM.',
  defaultCadenceSeconds: 15 * 60,
  defaultEnabled: true,
  defaultConfig: {},

  async run(ctx) {
    // Loaded on the first tick, not with the registry (as wishlist-sweep).
    const { leaveSiteThings } = await import('$lib/site-things/site-things.server');
    const n = await leaveSiteThings(new Date(ctx.now));
    return { outcome: 'ok', summary: `${n.trip} trips, ${n.recording} recordings, ${n.route} routes, ${n.project} projects`, details: { ...n } };
  },
};
