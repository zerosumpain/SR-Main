import { json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { retiredBuild } from '$lib/jkai/development-state.server';
import { builderClient } from '$lib/jkai/builder-client';

export const POST: RequestHandler = async ({ params, request }) => {
  const retired = await retiredBuild(params.id);
  if (retired) return json({ error: retired }, { status: 409 });
  try {
    const body = await request.json();
    const prompt = body.prompt?.trim();
    if (!prompt) {
      return json({ error: 'Improvement prompt is required' }, { status: 400 });
    }
    const modelOverride =
      body.modelProvider || body.modelId
        ? { provider: body.modelProvider, modelId: body.modelId }
        : undefined;
    await builderClient.continueBuild(params.id, prompt, modelOverride);
    return json({ ok: true });
  } catch (err: any) {
    return json({ error: err.message }, { status: 400 });
  }
};
