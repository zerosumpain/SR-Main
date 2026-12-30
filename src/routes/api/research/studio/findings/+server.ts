/** Findings across runs: ?run=&run=&kind=&standing=&q=&limit= */
import { json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { areaAccess } from '$lib/server/area-scope';
import { gather } from '$lib/research/studio.server';

export const GET: RequestHandler = async (event) => {
  const access = await areaAccess(event, 'research');
  const q = event.url.searchParams;
  return json({
    findings: await gather({
      principalId: access.own,
      runIds: q.getAll('run'),
      kind: q.get('kind') ?? undefined,
      standing: q.get('standing') ?? undefined,
      text: q.get('q') ?? undefined,
      limit: Number(q.get('limit')) || undefined,
    }),
  });
};
