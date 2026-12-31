/** The things made from one run, and asking for another. */
import { json, type RequestHandler } from '@sveltejs/kit';
import { requireResearchSession } from '$lib/deepdive/session-access.server';
import { canRead } from '$lib/server/area-scope';
import { cardOf, listArtefacts, startArtefact } from '$lib/research/make.server';
import { refusedMake, requireOwner } from '$lib/research/make/access.server';

export const GET: RequestHandler<{ id: string }> = async (event) => {
  const { access } = await requireResearchSession(event, event.params.id, 'read');
  const rows = await listArtefacts({ sessionId: event.params.id });
  return json({ artefacts: rows.filter((a) => canRead(a.principalId, access)).map(cardOf) });
};

export const POST: RequestHandler<{ id: string }> = async (event) => {
  await requireOwner(event);
  const { session } = await requireResearchSession(event, event.params.id, 'write');
  const body = await event.request.json().catch(() => ({}) as Record<string, unknown>);
  try {
    const others = Array.isArray(body.sessionIds) ? (body.sessionIds as string[]) : [];
    const artefact = await startArtefact({ ...body, sessionIds: [session.id, ...others] }, session.principalId);
    return json({ artefact: cardOf(artefact) }, { status: 202 });
  } catch (err) {
    return refusedMake(err);
  }
};
