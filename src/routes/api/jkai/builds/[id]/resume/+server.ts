import { json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { retiredBuild } from '$lib/jkai/development-state.server';
import { builderClient } from '$lib/jkai/builder-client';

export const POST: RequestHandler = async ({ params }) => {
  const retired = await retiredBuild(params.id);
  if (retired) return json({ error: retired }, { status: 409 });
  try {
    await builderClient.resumeBuild(params.id);
    return json({ ok: true });
  } catch (err: any) {
    return json({ error: err.message }, { status: 400 });
  }
};
