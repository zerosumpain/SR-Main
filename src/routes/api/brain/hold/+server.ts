// Hold: `{ on }`. Owner only, from his own browser.
import { json } from '@sveltejs/kit';
import { requireOwnerAction } from '$lib/server/owner-action';
import { setHold } from '$lib/brain/hold.server';
import type { RequestHandler } from './$types';

export const POST: RequestHandler = async (event) => {
  await requireOwnerAction(event);
  const body = (await event.request.json().catch(() => null)) as { on?: unknown } | null;
  if (typeof body?.on !== 'boolean') return json({ error: 'Say whether it is on or off.' }, { status: 400 });
  try {
    return json(await setHold(body.on, 'him'));
  } catch (err) {
    console.error('[brain] hold:', err instanceof Error ? err.message : err);
    return json({ error: 'It could not be saved.' }, { status: 500 });
  }
};
