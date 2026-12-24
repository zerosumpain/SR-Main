import { json, error } from '@sveltejs/kit';
import { builderClient } from '$lib/jkai/builder-client';
import { retiredBuild } from '$lib/jkai/development-state.server';
import type { RequestHandler } from './$types';

export const POST: RequestHandler = async ({ params }) => {
  const retired = await retiredBuild(params.id!);
  if (retired) throw error(409, retired);
  try {
    await builderClient.restartBuild(params.id!);
    return json({ ok: true });
  } catch (e: any) {
    if (e?.status) throw e;
    throw error(400, e?.message ?? 'restart failed');
  }
};
