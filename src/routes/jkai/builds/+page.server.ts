import { db } from '$lib/db';
import { jkaiBuildDeliveries, jkaiIterations } from '$lib/db/schema';
import { sql } from 'drizzle-orm';
import { laneStats } from '$lib/builds/lane-stats';
import { getBuildList } from '$lib/jkai/queries';
import { memberArchiveRow } from '$lib/member-view';
import { isOwnerRequest } from '$lib/server/owner';
import type { PageServerLoad } from './$types';

/**
 * Every build the site has made for itself: apps, explainers, Forge runs, and
 * the changes to the site that Develop used to build.
 *
 * Rounds are counted from the rows. `jkai_builds.iterations_completed` is a
 * read-modify-write over a row read at the top of an iteration, so concurrent
 * iterations lost each other's increments, and it is wrong on a third of them.
 */
export const load: PageServerLoad = async (event) => {
  const [all, counts, asked] = await Promise.all([
    getBuildList(),
    db.select({ buildId: jkaiIterations.buildId, n: sql<number>`count(*)::int` }).from(jkaiIterations).groupBy(jkaiIterations.buildId),
    // A delivery row alone is not enough: any build that asks a question gets one.
    db.select({ buildId: jkaiBuildDeliveries.buildId }).from(jkaiBuildDeliveries).where(sql`${jkaiBuildDeliveries.state}->>'commissioned' IS DISTINCT FROM 'false'`),
  ]);
  const rounds = new Map(counts.map((c) => [c.buildId, c.n]));
  const site = new Set(asked.map((d) => d.buildId));
  const rows = all.map((b) => ({ ...b, iterationCount: rounds.get(b.id) ?? 0, site: site.has(b.id) }));
  const lanes = laneStats(rows.filter((b) => !b.site));
  // Read-only for a member: the shape of it, never its prompts, config or cost.
  const member = !(await isOwnerRequest(event));
  return { rows: member ? rows.map((b) => ({ ...memberArchiveRow(b), site: b.site })) : rows, lanes, member };
};
