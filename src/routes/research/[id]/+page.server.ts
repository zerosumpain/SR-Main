import type { PageServerLoad } from './$types';
import { and, eq } from 'drizzle-orm';
import { redirect } from '@sveltejs/kit';
import { db } from '$lib/db';
import { entities, researchSessions } from '$lib/db/schema';
import { areaAccess, canWrite, readable } from '$lib/server/area-scope';
import { depthPreset } from '$lib/deepdive/depth';
import { coerceScope, describeScope } from '$lib/deepdive/scope';
import { coerceGrounding, isGrounded } from '$lib/deepdive/grounding';
import { isShared } from '$lib/deepdive/share';
import { driveFileStem, existingStems, researchFolder } from '$lib/deepdive/to-drive';
import { runViewOf, type PageExtras } from '$lib/components/research/run/view';
import { markSeen, runView } from '$lib/research/view.server';

/** Parts of a report written by the older engine that the shared view leaves out. */
function olderParts(report: unknown): PageExtras['older'] {
  const r = (report ?? {}) as Record<string, Array<Record<string, unknown>> | undefined>;
  const texts = (rows: Array<Record<string, unknown>> | undefined, key: string) =>
    (Array.isArray(rows) ? rows : []).map((row) => String(row?.[key] ?? '')).filter(Boolean);
  return {
    hypotheses: texts(r.hypotheses, 'hypothesis'),
    contradictions: texts(r.contradictions_map, 'tension'),
    followups: texts(r.suggested_followups, 'question'),
  };
}

export const load: PageServerLoad = async (event) => {
  const { params, url } = event;
  const access = await areaAccess(event, 'research');
  const [session] = await db
    .select()
    .from(researchSessions)
    // A run the caller may not read looks exactly like one that does not exist.
    .where(and(eq(researchSessions.id, params.id), readable(researchSessions.principalId, access)))
    .limit(1);

  if (!session) throw redirect(302, '/research');

  const run = await runView(session.id, { access });
  const owner = access.level === 'owner';
  const mayWrite = canWrite(session.principalId, access);

  // Drive is the owner's own store. Older runs' copies are known only by their names.
  let savedSourceIds: string[] = [];
  if (owner && session.engine === 'classic' && run.sources.length) {
    const folder = session.driveFolder ?? researchFolder(session.topic);
    const stems = await existingStems(folder);
    savedSourceIds = run.sources
      .filter((s) => stems.has(driveFileStem(folder, { ...s, domain: s.publisher })))
      .map((s) => s.id);
  }

  const centrality = (session.report as { entity_centrality?: Record<string, number> } | null)?.entity_centrality ?? {};
  const central = Object.entries(centrality).sort((a, b) => b[1] - a[1]).slice(0, 12);
  let topEntities: string[] = [];
  if (central.length) {
    const rows = await db.select({ id: entities.id, name: entities.name }).from(entities).where(eq(entities.sessionId, session.id));
    const names = new Map(rows.map((e) => [e.id, e.name]));
    topEntities = central.map(([id]) => names.get(id)).filter((n): n is string => !!n);
  }

  const page: PageExtras = {
    canWrite: mayWrite,
    ownRun: session.principalId === access.own,
    shared: isShared(session),
    budgetMs: depthPreset(session.depth as Parameters<typeof depthPreset>[0]).budgetMs,
    grounded: isGrounded(coerceGrounding(session.grounding)),
    scopeLabel: describeScope(coerceScope(session.scope)),
    savedSourceIds,
    older: olderParts(session.report),
    topEntities,
  };

  // After the view is read, so it can still say what was new. Somebody else looking is not reading it.
  if (mayWrite && page.ownRun) await markSeen(session.id);

  return { run, owner, page, initialView: runViewOf(url.searchParams.get('view')) };
};
