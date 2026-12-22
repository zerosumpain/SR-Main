// src/lib/daydream/outcomes.server.ts
//
// The reads behind `outcomes.ts`. Owner only: every line carries the title of
// a note. A build's progress on the backlog is looked up by the route, which
// may import `$lib/selfimprove`; this module may not (see register.server.ts).

import { loadImpact } from './impact.server';
import { outcomes, type Outcome } from './outcomes';
import { loadRegisterRoom, type RegisterRoom } from './register.server';
import type { Impact } from './impact';

export interface OutcomesRoom {
  impact: Impact;
  list: Outcome[];
  trackers: RegisterRoom['trackers'];
}

/** `follow` fills in each entry's progress before the two lists are joined. */
export async function loadOutcomes(now = new Date(), follow?: (entries: RegisterRoom['entries']) => Promise<void>): Promise<OutcomesRoom> {
  const [room, { impact, results }] = await Promise.all([loadRegisterRoom(now), loadImpact(now)]);
  await follow?.(room.entries);
  return { impact, list: outcomes(room.entries, results), trackers: room.trackers };
}

/** The newest few for a page that only wants to show daydream is worth answering. */
export async function latestOutcomes(limit: number, now = new Date()): Promise<Outcome[]> {
  const { list } = await loadOutcomes(now);
  return list.filter((o) => o.state !== 'undone' && !o.start).slice(0, limit);
}
