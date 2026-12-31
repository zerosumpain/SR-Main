/** Every thing made by the reader, newest first. `?kind=` narrows it. */
import { json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { areaAccess } from '$lib/server/area-scope';
import { cardOf, listArtefacts } from '$lib/research/make.server';

export const GET: RequestHandler = async (event) => {
  const access = await areaAccess(event, 'research');
  const rows = await listArtefacts({ principalId: access.own, kind: event.url.searchParams.get('kind') ?? undefined });
  return json({ artefacts: rows.map(cardOf) });
};
