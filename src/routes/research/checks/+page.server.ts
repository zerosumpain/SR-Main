import type { PageServerLoad } from './$types';
import { listChecks } from '$lib/research/check.server';
import { areaAccess } from '$lib/server/area-scope';

export const load: PageServerLoad = async (event) => {
  const access = await areaAccess(event, 'research');
  return { owner: access.level === 'owner', checks: await listChecks(access.level === 'owner' ? null : access.own) };
};
