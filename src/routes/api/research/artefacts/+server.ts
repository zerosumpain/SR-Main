/** Every made thing, and making one from several runs or picked findings. */
import { json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { areaAccess } from '$lib/server/area-scope';
import { cardOf, listArtefacts, startArtefact } from '$lib/research/make.server';
import { refusedMake, requireOwner } from '$lib/research/make/access.server';

export const GET: RequestHandler = async (event) => {
  const access = await areaAccess(event, 'research');
  const kind = event.url.searchParams.get('kind') ?? undefined;
  const rows = await listArtefacts({ kind, principalId: access.level === 'owner' ? undefined : access.own });
  return json({ artefacts: rows.map(cardOf) });
};

export const POST: RequestHandler = async (event) => {
  const access = await requireOwner(event);
  const body = await event.request.json().catch(() => ({}) as Record<string, unknown>);
  try {
    return json({ artefact: cardOf(await startArtefact(body as never, access.own)) }, { status: 202 });
  } catch (err) {
    return refusedMake(err);
  }
};
