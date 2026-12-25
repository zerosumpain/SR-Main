/**
 * POST /api/jkai/codegraph/query — run one CGQL query.
 *
 * Two callers, two credentials:
 *   - homeserv, service-to-service, carrying the same bearer the ingest uses;
 *   - the owner, from chat or the UI, via the normal Auth.js session.
 *
 * Every call is written to `codegraph_queries`, INCLUDING the ones that return
 * nothing: a retrieval system that logs only its hits cannot be told from one
 * that is quietly doing nothing.
 */
import { json, error } from '@sveltejs/kit';
import { db } from '$lib/db';
import { codegraphQueries } from '$lib/db/schema';
import { codegraphAuthFailure, codegraphServiceAuthorized } from '$lib/codegraph/auth';
import { CgqlError, parseCgql, servedForPlan } from '$lib/codegraph/query';
import { renderContext, runPlan } from '$lib/codegraph/retrieve';
import { isOwnerEmail } from '$lib/server/access';
import type { RequestHandler } from './$types';

export const POST: RequestHandler = async ({ request, locals }) => {
  const service = codegraphServiceAuthorized(request);
  if (!service) {
    // Fall back to the owner session. `locals.session` is set by
    // the Auth.js handle; this route is NOT in the hooks bypass for anything
    // other than an exact-path service call, so an anonymous request never
    // reaches here without a token.
    //
    // The OWNER session, not any session: the lessons returned here include
    // every Claude memory note verbatim, and the hook lets this exact path
    // through for POST, so a signed-in guest would otherwise read them all.
    const session = await locals.auth?.();
    if (!session?.user) throw error(401, codegraphAuthFailure(request));
    if (!isOwnerEmail(session.user.email)) throw error(403, 'Forbidden');
  }

  const body = (await request.json().catch(() => null)) as {
    query?: string; repo?: string; channel?: string;
  } | null;

  if (body?.query !== undefined && typeof body.query !== 'string') throw error(400, 'query must be text');
  const queryText = (body?.query ?? '').trim();
  if (!queryText) throw error(400, 'missing query');

  const channel = service && body?.channel === 'push' ? 'push' : 'chat';
  const started = Date.now();

  let plan;
  try {
    plan = parseCgql(queryText);
  } catch (e) {
    if (e instanceof CgqlError) {
      // Log the parse failure too — a caller generating bad CGQL is a bug we
      // want visible in SQL, not a silent 400 nobody counts.
      await db.insert(codegraphQueries).values({
        channel,
        query: queryText, outcome: 'failed', errorMessage: `${e.message} (at ${e.position})`,
        durationMs: Date.now() - started,
      }).catch(() => {});
      throw error(400, `${e.message} (at character ${e.position})`);
    }
    throw e;
  }

  try {
    const result = await runPlan(plan, { repo: body?.repo });
    const rendered = renderContext(result);
    const block = rendered.block;

    await db.insert(codegraphQueries).values({
      channel,
      query: queryText,
      outcome: result.outcome,
      servedFor: servedForPlan(plan),
      episodeIds: rendered.episodeIds,
      lessonIds: rendered.lessonIds,
      evidence: rendered,
      charsServed: block.length,
      durationMs: result.durationMs,
    }).catch(() => {});

    return json({
      ok: true,
      outcome: result.outcome,
      block,
      lessons: result.lessons.filter(l => rendered.lessonIds.includes(l.id)),
      episodes: result.episodes.filter(e => rendered.episodeIds.includes(e.id)),
      nodes: result.nodes,
      durationMs: result.durationMs,
    });
  } catch (e) {
    const message = (e as Error).message ?? 'query failed';
    await db.insert(codegraphQueries).values({
      channel,
      query: queryText, outcome: 'failed', errorMessage: message.slice(0, 500),
      durationMs: Date.now() - started,
    }).catch(() => {});
    // 502, not 200-with-empty: an infrastructure fault must never be
    // indistinguishable from "there is no precedent for this".
    throw error(502, `codegraph query failed: ${message}`);
  }
};
