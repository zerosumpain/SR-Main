// One part of the factory set going again: `{ id, op }`, op `retry` or `resume`.
// Owner only, from his own browser.
import { json } from '@sveltejs/kit';
import { requireOwnerAction } from '$lib/server/owner-action';
import { wakePart } from '$lib/brain/factory.server';
import type { RequestHandler } from './$types';

export const POST: RequestHandler = async (event) => {
  await requireOwnerAction(event);
  const body = (await event.request.json().catch(() => null)) as { id?: unknown; op?: unknown } | null;
  if (typeof body?.id !== 'string' || (body.op !== 'retry' && body.op !== 'resume')) return json({ error: 'That is not something this takes.' }, { status: 400 });
  try {
    const out = await wakePart(body.id, body.op);
    return out.ok ? json(out) : json({ error: out.reason }, { status: 409 });
  } catch (err) {
    console.error('[brain] a part not set going:', err instanceof Error ? err.message : err);
    return json({ error: 'It could not be set going just now.' }, { status: 500 });
  }
};
