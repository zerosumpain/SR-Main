/** The two questions only the phone asks: has this run changed, and is anything new? */
import { sql } from 'drizzle-orm';
import { db } from '$lib/db';
import {
  facts, researchArtefacts, researchLeads, researchLinks, researchSessions, researchSteps, researchUpdates, researchWatches, sources,
} from '$lib/db/schema';

/**
 * A short mark that changes when anything `runView` shows of the run could have.
 * One query of counts and latest times, so a phone following a run costs almost
 * nothing while nothing happens. `as` is who is reading: a change of access is a change.
 */
export async function runVersion(id: string, as: string): Promise<string> {
  const of = (column: unknown) => sql`${column} = ${id}`;
  const res = await db.execute<{ v: string }>(sql`
    SELECT md5(concat_ws('|',
      ${as}::text,
      (now() AT TIME ZONE 'Europe/London')::date,
      (SELECT concat_ws(',', ${researchSessions.status}, ${researchSessions.round}, ${researchSessions.topic}, ${researchSessions.stopRequestedAt},
          ${researchSessions.pauseRequestedAt}, ${researchSessions.completedAt}, ${researchSessions.nextRoundAt}, ${researchSessions.endsAt},
          ${researchSessions.cadenceHours}, ${researchSessions.seenAt}, ${researchSessions.errorMessage}, md5(coalesce(${researchSessions.report}::text, '')),
          ${researchSessions.heartbeatAt} < now() - interval '90 seconds')
        FROM ${researchSessions} WHERE ${of(researchSessions.id)}),
      (SELECT concat_ws(',', count(*), max(${researchSteps.startedAt}), max(${researchSteps.finishedAt}), count(*) FILTER (WHERE ${researchSteps.status} = 'running'))
        FROM ${researchSteps} WHERE ${of(researchSteps.sessionId)}),
      (SELECT concat_ws(',', count(*), max(${sources.fetchedAt}), string_agg(${sources.readState}, '' ORDER BY ${sources.id}))
        FROM ${sources} WHERE ${of(sources.sessionId)}),
      (SELECT concat_ws(',', count(*), count(${facts.dismissedAt}), count(*) FILTER (WHERE ${facts.deskState} = 'archived'), string_agg(${facts.standing}, '' ORDER BY ${facts.id}))
        FROM ${facts} WHERE ${of(facts.sessionId)}),
      (SELECT concat_ws(',', count(*), max(${researchUpdates.createdAt})) FROM ${researchUpdates} WHERE ${of(researchUpdates.sessionId)}),
      (SELECT concat_ws(',', count(*), max(${researchArtefacts.updatedAt}), count(${researchArtefacts.staleAt}), string_agg(${researchArtefacts.status}, '' ORDER BY ${researchArtefacts.id}))
        FROM ${researchArtefacts} WHERE ${of(researchArtefacts.sessionId)}),
      (SELECT concat_ws(',', count(*), max(${researchWatches.lastCheckedAt}), max(${researchWatches.lastChangedAt}), string_agg(${researchWatches.status}, '' ORDER BY ${researchWatches.id}))
        FROM ${researchWatches} WHERE ${of(researchWatches.sessionId)}),
      (SELECT concat_ws(',', count(*), count(${researchLinks.dismissedAt})) FROM ${researchLinks} WHERE ${of(researchLinks.sessionId)}),
      (SELECT concat_ws(',', count(*), string_agg(${researchLeads.status}, '' ORDER BY ${researchLeads.id})) FROM ${researchLeads} WHERE ${of(researchLeads.sessionId)})
    )) AS v`);
  return res.rows[0].v.slice(0, 16);
}

export interface ResearchNew {
  /** How many of the reader's runs have something they have not seen. */
  runs: number;
  latest: { id: string; topic: string; line: string } | null;
}

/**
 * News from the reader's own runs in the last fortnight: an update since they
 * opened it, or a long run that has finished since.
 */
export async function newResearch(principalId: string): Promise<ResearchNew> {
  const res = await db.execute<{ id: string; topic: string; line: string; runs: number }>(sql`
    WITH news AS (
      SELECT ${researchUpdates.sessionId} AS id, ${researchUpdates.createdAt} AS at, ${researchUpdates.headline} AS line
        FROM ${researchUpdates} JOIN ${researchSessions} ON ${researchSessions.id} = ${researchUpdates.sessionId}
        WHERE ${researchSessions.principalId} = ${principalId} AND ${researchUpdates.createdAt} > now() - interval '14 days'
          AND (${researchSessions.seenAt} IS NULL OR ${researchUpdates.createdAt} > ${researchSessions.seenAt})
      UNION ALL
      SELECT ${researchSessions.id}, ${researchSessions.completedAt}, 'Research finished'
        FROM ${researchSessions}
        WHERE ${researchSessions.principalId} = ${principalId} AND ${researchSessions.engine} = 'steps'
          AND ${researchSessions.status} IN ('complete', 'partial') AND ${researchSessions.completedAt} > now() - interval '14 days'
          AND (${researchSessions.seenAt} IS NULL OR ${researchSessions.completedAt} > ${researchSessions.seenAt})
    ), newest AS (
      SELECT DISTINCT ON (id) id, at, line FROM news ORDER BY id, at DESC
    )
    SELECT newest.id, ${researchSessions.topic} AS topic, newest.line, count(*) OVER ()::int AS runs
      FROM newest JOIN ${researchSessions} ON ${researchSessions.id} = newest.id
      ORDER BY newest.at DESC LIMIT 1`);
  const top = res.rows[0];
  return top ? { runs: top.runs, latest: { id: top.id, topic: top.topic, line: top.line } } : { runs: 0, latest: null };
}

/**
 * Hand a phone's request to the page's own handler, so both keep one set of
 * rules: who may, the daily cap, what is refused and in which words. The device
 * wrapper has already made the request the reader's own (`locals`).
 */
export function asWeb(handler: unknown, event: object, body?: unknown): Promise<Response> {
  const given = event as { url: URL; request: Request };
  const request =
    body === undefined
      ? given.request
      : new Request(given.url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body), signal: given.request.signal });
  return (handler as (e: unknown) => Promise<Response>)({ ...event, request });
}

/** The web's reply cut to the phone's shape. A refusal passes through as it is. */
export async function reshape<T>(response: Response, to: (body: T) => object): Promise<Response> {
  if (!response.ok) return response;
  return Response.json(to((await response.json()) as T), { status: response.status });
}

/** A JSON object body, or an empty one: every field is then checked by name. */
export async function bodyOf(request: Request): Promise<Record<string, unknown>> {
  const body = await request.json().catch(() => null);
  return body && typeof body === 'object' && !Array.isArray(body) ? (body as Record<string, unknown>) : {};
}

export const offsetOf = (url: URL): number => Math.max(0, Math.floor(Number(url.searchParams.get('offset')) || 0));
