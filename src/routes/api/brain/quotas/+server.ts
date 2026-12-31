// What is left of everything with a limit, for the menu on jkai's bar. Owner only.
import { error, json } from '@sveltejs/kit';
import { isOwnerRequest } from '$lib/server/owner';
import { loadQuotas } from '$lib/today/quotas.server';
import type { RequestHandler } from './$types';

export const GET: RequestHandler = async (event) => {
  if (!(await isOwnerRequest(event))) throw error(403, 'owner access required');
  return json(await loadQuotas(), { headers: { 'cache-control': 'private, no-store' } });
};
