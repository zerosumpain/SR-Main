/**
 * One run: what every client shows of it, renaming and settings, and removal.
 *
 * A run made of steps is followed by asking again: `?since=<time>` returns the
 * same view with only the updates that are newer.
 */
import { json, type RequestHandler } from '@sveltejs/kit';
import { and, eq } from 'drizzle-orm';
import { db } from '$lib/db';
import { researchSessions } from '$lib/db/schema';
import { requireResearchSession } from '$lib/deepdive/session-access.server';
import { deleteResearchSessionRows } from '$lib/deepdive/delete-session';
import { requestStop } from '$lib/deepdive/worker';
import { refused, updateRun } from '$lib/research/runs.server';
import { markSeen, runView } from '$lib/research/view.server';
import { canWrite, writable } from '$lib/server/area-scope';

export const GET: RequestHandler<{ id: string }> = async (event) => {
  const { session, access } = await requireResearchSession(event, event.params.id, 'read');
  const since = Date.parse(event.url.searchParams.get('since') ?? '');
  const canChange = canWrite(session.principalId, access);
  const view = await runView(session.id, { access, since: Number.isFinite(since) ? new Date(since) : undefined });
  // Opening it is reading it; a poll is not, and nor is somebody else looking.
  if (!Number.isFinite(since) && canChange && session.principalId === access.own) await markSeen(session.id);
  return json({ ...view, canWrite: canChange });
};

export const PATCH: RequestHandler<{ id: string }> = async (event) => {
  const { access } = await requireResearchSession(event, event.params.id, 'write');
  const body = (await event.request.json().catch(() => ({}))) as Record<string, unknown>;
  // What a run may spend is the owner's to set.
  if (access.level !== 'owner' && ['limits', 'cadenceHours', 'endsAt'].some((k) => body[k] !== undefined)) {
    return json({ error: 'Only the owner can change what a run may spend.' }, { status: 403 });
  }
  try {
    const run = await updateRun(event.params.id, body);
    return json({ ok: true, topic: run.topic, limits: run.limits, cadenceHours: run.cadenceHours, endsAt: run.endsAt });
  } catch (err) {
    return refused(err);
  }
};

export const DELETE: RequestHandler<{ id: string }> = async (event) => {
  const { session, access } = await requireResearchSession(event, event.params.id, 'write');
  // A short run still going here must not write into rows that are about to go.
  requestStop(session.id);
  await db.transaction(async (tx) => {
    // Follow-ups stay, without the lineage. Only those the caller may change.
    await tx
      .update(researchSessions)
      .set({ parentSessionId: null })
      .where(and(eq(researchSessions.parentSessionId, session.id), writable(researchSessions.principalId, access)));
    await deleteResearchSessionRows(tx, session.id);
  });
  return new Response(null, { status: 204 });
};
