/**
 * Unified research API.
 *
 * One endpoint creates a run at any depth. Before v3 the tier decided which
 * ENDPOINT you called (`/quickanswer` form action vs `POST /api/deepdive`),
 * which meant every caller — the launcher, two workflow nodes, the site tools —
 * carried its own branch on tier. Depth is now a parameter, not a route.
 *
 * `investigation` (and anything that keeps looking) is a step-engine run,
 * written to the database for the background process; the shorter depths run
 * here and now.
 */
import { json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { db } from '$lib/db';
import { researchSessions } from '$lib/db/schema';
import { and, eq, inArray } from 'drizzle-orm';
import { coerceDepth, depthPreset } from '$lib/deepdive/depth';
import { RESTS_ON_PRIVATE, usesPrivate } from '$lib/deepdive/private.server';
import { coerceScope } from '$lib/deepdive/scope';
import { coerceGrounding } from '$lib/deepdive/grounding';
import { startResearch } from '$lib/deepdive/worker';
import { depthTimings } from '$lib/deepdive/timings';
import { areaAccess, readable, writable } from '$lib/server/area-scope';
import { reserveResearchStart } from '$lib/deepdive/session-access.server';
import { deleteResearchSessionRows } from '$lib/deepdive/delete-session';
import { refused, startRun } from '$lib/research/runs.server';
import { cursorOf, runCards } from '$lib/research/view.server';
import { RESEARCH_KINDS } from '$lib/research/types';

/**
 * The seed context as stored. A member's is taken as given, minus `fromIntel`:
 * that flag is `/api/jkai/intel/commission`'s, and a run carrying it commits
 * into the owner's intel graph when it finishes.
 */
function seedFor(raw: unknown, owner: boolean): object | null {
  if (!raw || typeof raw !== 'object') return null;
  if (owner) return raw;
  const { fromIntel: _dropped, ...rest } = raw as Record<string, unknown>;
  return rest;
}

export const POST: RequestHandler = async (event) => {
  const { request } = event;
  const access = await areaAccess(event, 'research');
  let body: Record<string, unknown>;
  try {
    body = await request.json();
  } catch {
    return json({ error: 'Invalid JSON body' }, { status: 400 });
  }

  const topic = typeof body.topic === 'string' ? body.topic.trim() : '';
  if (!topic) return json({ error: 'A topic is required' }, { status: 400 });

  // Keeping on looking, or being asked to look into it once, is the step engine's: naming either is naming the depth.
  const depth = body.mode === 'standing' || (body.mode === 'once' && body.depth === undefined) ? 'investigation' : coerceDepth(body.depth);
  const preset = depthPreset(depth);
  const scope = coerceScope(body.scope);

  /**
   * Grounding is an `instant`-only choice, and forced off everywhere else.
   *
   * Every other tier gathers its own sources through Tavily, so honouring a
   * `grounding` on one would either do nothing or quietly add a second, unasked
   * search bill on top of the one the tier already runs.
   */
  const grounding = depth === 'instant' ? coerceGrounding(body.grounding) : 'off';

  // A member's run is capped (depth, runs a day); the owner's never is.
  await reserveResearchStart(access, depth);
  // A child must belong to a parent the caller can read — otherwise `explore`'s
  // lineage would hang a member's run off John's.
  const parentSessionId = typeof body.parentSessionId === 'string' ? body.parentSessionId : null;
  if (parentSessionId && access.level !== 'owner') {
    const [parent] = await db
      .select({ id: researchSessions.id })
      .from(researchSessions)
      .where(and(eq(researchSessions.id, parentSessionId), readable(researchSessions.principalId, access)))
      .limit(1);
    if (!parent) return json({ error: 'Parent session not found' }, { status: 404 });
  }

  const goals = Array.isArray(body.goals)
    ? (body.goals as unknown[]).filter((g): g is string => typeof g === 'string' && !!g.trim())
    : [];

  const links = Array.isArray(body.links) ? (body.links as unknown[]).filter((l): l is string => typeof l === 'string') : [];
  const driveFileIds = Array.isArray(body.driveFileIds) ? body.driveFileIds : [];
  const kind = (RESEARCH_KINDS as readonly string[]).includes(body.kind as string) ? (body.kind as string) : 'knowledge';
  const seedContext = seedFor(body.seedContext, access.level === 'owner');

  // Following up a gap or an idea makes the run's own words the question, and the question is searched for.
  const from = (seedContext as { type?: unknown } | null)?.type;
  if (parentSessionId && (from === 'gap' || from === 'hypothesis') && (await usesPrivate(parentSessionId))) {
    return json({ error: RESTS_ON_PRIVATE }, { status: 409 });
  }

  // Only the owner gets this far: `reserveResearchStart` refuses a member this depth.
  if (depth === 'investigation') {
    try {
      const run = await startRun({
        topic,
        goals,
        kind,
        mode: body.mode as string | undefined,
        scope,
        links,
        driveFileIds: driveFileIds as string[],
        limits: body.limits as Record<string, unknown> | undefined,
        cadenceHours: body.cadenceHours as number | undefined,
        endsAt: body.endsAt as string | undefined,
        parentSessionId: parentSessionId ?? undefined,
        seedContext,
        principalId: access.own,
      });
      return json(run, { status: 201 });
    } catch (err) {
      return refused(err);
    }
  }

  if (driveFileIds.length) return json({ error: 'Drive files can be added to an investigation only.' }, { status: 400 });

  // A caller may narrow the budget but never widen it past the tier's promise —
  // otherwise "brief" stops meaning "under two minutes".
  const requested = typeof body.budgetMs === 'number' && body.budgetMs > 0 ? body.budgetMs : null;
  const budgetMs =
    preset.budgetMs == null
      ? requested
      : requested
        ? Math.min(requested, preset.budgetMs)
        : preset.budgetMs;

  const [session] = await db
    .insert(researchSessions)
    .values({
      topic,
      goals,
      depth,
      kind,
      grounding,
      // Links given with a short run are pages it reads before anything it finds.
      scope: links.length ? coerceScope({ ...scope, seedUrls: [...scope.seedUrls, ...links] }) : scope,
      budgetMs,
      config: preset.config,
      plan: (body.plan as object | undefined) ?? null,
      status: 'draft',
      parentSessionId,
      seedContext,
      principalId: access.own,
    })
    .returning();

  startResearch(session.id);

  return json(session, { status: 201 });
};

/**
 * Recent runs across every tier, plus the measured p50 per depth.
 *
 * The launcher quotes those p50s instead of a promised duration: "how long will
 * this take" deserves an answer from this machine's own history rather than a
 * number someone typed into a blurb.
 */
export const GET: RequestHandler = async (event) => {
  const { url } = event;
  const access = await areaAccess(event, 'research');
  const limit = Math.min(100, Math.max(1, Number(url.searchParams.get('limit') ?? 50) || 50));
  const param = (name: string) => url.searchParams.get(name)?.trim() || undefined;

  const runs = await runCards({ access, limit, q: param('q'), kind: param('kind'), status: param('status'), cursor: param('cursor') });

  return json({
    runs,
    nextCursor: runs.length === limit ? cursorOf(runs[runs.length - 1]) : null,
    timings: await depthTimings(),
  });
};

/** Bulk delete, used by the launcher's history list. Only runs the caller may change. */
export const DELETE: RequestHandler = async (event) => {
  const { request } = event;
  const access = await areaAccess(event, 'research');
  const body = await request.json().catch(() => ({}) as Record<string, unknown>);
  const ids = Array.isArray(body.ids)
    ? (body.ids as unknown[]).filter((i): i is string => typeof i === 'string')
    : [];
  if (!ids.length) return json({ error: 'No ids given' }, { status: 400 });
  // A run's rows mostly have no cascade, so each is taken apart in order; all or none.
  const deleted = await db.transaction(async (tx) => {
    const mine = await tx
      .select({ id: researchSessions.id })
      .from(researchSessions)
      .where(and(inArray(researchSessions.id, ids), writable(researchSessions.principalId, access)))
      .for('update');
    for (const run of mine) await deleteResearchSessionRows(tx, run.id);
    return mine.length;
  });
  return json({ deleted });
};
