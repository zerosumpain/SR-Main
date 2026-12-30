/** A question for the next round of a run. A finished or resting run starts one now. */
import { json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { requireResearchSession } from '$lib/deepdive/session-access.server';
import { askNext, refused } from '$lib/research/runs.server';

export const POST: RequestHandler = async (event) => {
  const { access } = await requireResearchSession(event, event.params.id, 'write');
  if (access.level !== 'owner') return json({ error: 'Only the owner can ask a run for more.' }, { status: 403 });
  const body = await event.request.json().catch(() => ({}) as Record<string, unknown>);
  try {
    return json({ ok: true, ...(await askNext(event.params.id, typeof body.question === 'string' ? body.question : '')) });
  } catch (err) {
    return refused(err);
  }
};
