/** One fact check, for a caller waiting on it. */
import { error, json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { areaAccess, canRead } from '$lib/server/area-scope';
import { getCheck } from '$lib/research/check.server';

export const GET: RequestHandler = async (event) => {
  const access = await areaAccess(event, 'research');
  const check = await getCheck(event.params.id);
  if (!check || !canRead(check.principalId, access)) throw error(404, 'Not found');
  return json({ check });
};
