/** Ask for a draft from picked findings or whole runs. It is written in the background. */
import { json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { cardOf } from '$lib/research/make.server';
import { refusedMake, requireOwner } from '$lib/research/make/access.server';
import { startDraft } from '$lib/research/studio.server';

export const POST: RequestHandler = async (event) => {
  const access = await requireOwner(event);
  const body = await event.request.json().catch(() => ({}) as Record<string, unknown>);
  try {
    return json({ artefact: cardOf(await startDraft(body as never, access.own)) }, { status: 202 });
  } catch (err) {
    return refusedMake(err);
  }
};
