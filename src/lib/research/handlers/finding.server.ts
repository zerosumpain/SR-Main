/** Throw a finding away, or bring it back. A dismissed finding is left out of answers and search. */
import { json, type RequestHandler } from '@sveltejs/kit';
import { and, eq, sql } from 'drizzle-orm';
import { db } from '$lib/db';
import { facts } from '$lib/db/schema';
import { markStale } from '$lib/research/make.server';
import { requireResearchSession } from '$lib/deepdive/session-access.server';

export const PATCH: RequestHandler<{ id: string; factId: string }> = async (event) => {
  const { session } = await requireResearchSession(event, event.params.id, 'write');
  const body = await event.request.json().catch(() => ({}) as Record<string, unknown>);
  if (body.action !== 'dismiss' && body.action !== 'restore') {
    return json({ error: 'Unknown action. Use dismiss or restore.' }, { status: 400 });
  }
  const dismiss = body.action === 'dismiss';
  const rows = await db
    .update(facts)
    .set({
      dismissedAt: dismiss ? new Date() : null,
      // The old desk's way of saying the same thing is undone too.
      ...(dismiss ? {} : { deskState: sql`CASE WHEN ${facts.deskState} = 'archived' THEN 'unfiled' ELSE ${facts.deskState} END` }),
    })
    .where(and(eq(facts.id, event.params.factId), eq(facts.sessionId, session.id)))
    .returning({ id: facts.id });
  // Restoring one leaves what was made out of date too: it was made without it, or marked when it went.
  if (rows.length && dismiss) await markStale({ factIds: [rows[0].id] }, 'A finding it used has since been dismissed.');
  return rows.length ? json({ ok: true, dismissed: dismiss }) : json({ error: 'No such finding in this run.' }, { status: 404 });
};
