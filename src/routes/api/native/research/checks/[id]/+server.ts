/** One check, for a phone waiting on it. */
import { json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { withNativeAccess } from '$lib/server/native-handler';
import { areaAccess, canRead } from '$lib/server/area-scope';
import { getCheck } from '$lib/research/check.server';
import { checkWire } from '$lib/research/phone-wire';

export const GET: RequestHandler = withNativeAccess('research', async (event) => {
  const access = await areaAccess(event, 'research');
  const check = await getCheck(event.params.id);
  return check && canRead(check.principalId, access) ? { check: checkWire(check) } : json({ error: 'Not found' }, { status: 404 });
});
