import { db } from '$lib/db';
import { jkaiBuilds, jkaiBuildDeliveries, jkaiIterations, jkaiLogs } from '$lib/db/schema';
import { eq, asc, desc } from 'drizzle-orm';
import { error } from '@sveltejs/kit';
import { criterionResult, isCommissioned } from '$lib/jkai/development';
import { env as publicEnv } from '$env/dynamic/public';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ params }) => {
  const [build] = await db
    .select()
    .from(jkaiBuilds)
    .where(eq(jkaiBuilds.id, params.id));

  if (!build) throw error(404, 'Build not found');

  const iterations = await db
    .select()
    .from(jkaiIterations)
    .where(eq(jkaiIterations.buildId, params.id))
    .orderBy(asc(jkaiIterations.number));

  const logs = await db
    .select()
    .from(jkaiLogs)
    .where(eq(jkaiLogs.buildId, params.id))
    .orderBy(desc(jkaiLogs.id))
    .limit(200);

  // V3 = single-pane terminal-style stream — opt in via PUBLIC_BUILDS_V3=true.
  // Otherwise the lanes-based V2 view is the default.
  const v3 = publicEnv.PUBLIC_BUILDS_V3 === 'true';

  // A change to the site, asked for on Develop before 2026-12-24. Its workspace is
  // gone: what was asked, what it met and where it went are kept here, and
  // nothing on the page starts it again.
  const [delivery] = await db
    .select({ state: jkaiBuildDeliveries.state })
    .from(jkaiBuildDeliveries)
    .where(eq(jkaiBuildDeliveries.buildId, params.id));
  const asked = delivery && isCommissioned(delivery.state)
    ? {
        outcome: delivery.state.brief.outcome,
        criteria: delivery.state.criteria.map((c) => ({ text: c.text, met: criterionResult(c, delivery.state.candidate).verdict === 'passed' })),
        prUrl: delivery.state.release?.prUrl ?? null,
      }
    : null;

  return { build, iterations, logs: logs.reverse(), v3, asked };
};
