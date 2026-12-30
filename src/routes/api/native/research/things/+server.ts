/** Every thing made by the reader, newest first: ?kind= &offset= &limit= */
import type { RequestHandler } from './$types';
import { clampLimit, withNativeAccess } from '$lib/server/native-handler';
import { areaAccess } from '$lib/server/area-scope';
import { cardOf, listArtefacts } from '$lib/research/make.server';
import { offsetOf } from '$lib/research/phone.server';
import { pageOf, thingWire } from '$lib/research/phone-wire';

export const GET: RequestHandler = withNativeAccess('research', async (event) => {
  const access = await areaAccess(event, 'research');
  const rows = await listArtefacts({ principalId: access.own, kind: event.url.searchParams.get('kind') ?? undefined });
  const reader = { owner: access.level === 'owner', canWrite: true };
  return pageOf(rows.map((a) => thingWire(cardOf(a), reader)), offsetOf(event.url), clampLimit(event.url.searchParams.get('limit'), 30, 100));
});
