import type { PageServerLoad } from './$types';
import { error } from '@sveltejs/kit';
import { and, asc, eq, isNotNull, isNull, or, sql } from 'drizzle-orm';
import { env } from '$env/dynamic/private';
import { db } from '$lib/db';
import { factEvidence, facts } from '$lib/db/schema';
import { findSharedSession } from '$lib/deepdive/share';
import { publicReport } from '$lib/components/research/shared/public-report';
import { reportOf, runSources, viewStatus } from '$lib/research/view.server';
import type { AreaAccess } from '$lib/server/area-predicates';
import { noteShareOpenFrom } from '$lib/shares/opens';

/** Whoever holds the link: nobody's own rows, and none of the owner's extras. */
const STRANGER: AreaAccess = { level: 'self', own: '' };

export const load: PageServerLoad = async (event) => {
  const { params } = event;
  // Asked on every load, so a link that has been switched off stops at once.
  const session = await findSharedSession(params.token);
  if (!session) throw error(404, 'This link does not open anything. It may have been switched off.');
  event.setHeaders({ 'cache-control': 'private, no-store', 'x-robots-tag': 'noindex, nofollow' });
  if (!event.isDataRequest) {
    noteShareOpenFrom('research', session.id, event, env.AUTH_SECRET ?? '', { token: params.token });
  }

  const [sources, quotes, dismissed] = await Promise.all([
    runSources(session, STRANGER),
    db
      .select({ sourceId: factEvidence.sourceId, quote: factEvidence.quote })
      .from(factEvidence)
      .innerJoin(facts, eq(facts.id, factEvidence.factId))
      .where(and(eq(factEvidence.sessionId, session.id), isNull(facts.dismissedAt), sql`${facts.deskState} is distinct from 'archived'`))
      .orderBy(asc(factEvidence.createdAt)),
    db
      .select({ id: facts.id })
      .from(facts)
      .where(and(eq(facts.sessionId, session.id), or(isNotNull(facts.dismissedAt), eq(facts.deskState, 'archived')))),
  ]);

  return {
    report: publicReport({
      topic: session.topic,
      status: viewStatus(session.status),
      createdAt: session.createdAt,
      completedAt: session.completedAt,
      report: reportOf(session),
      sources,
      quotes,
      dismissed: new Set(dismissed.map((f) => f.id)),
    }),
  };
};
