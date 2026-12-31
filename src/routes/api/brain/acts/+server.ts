// What jkai did, and undo: `{ op: 'undo', id }` takes back one of them. Owner only,
// and undo only from his own browser: the press is what allows the call that takes it back.
import { error, json } from '@sveltejs/kit';
import { isOwnerRequest } from '$lib/server/owner';
import { requireOwnerAction } from '$lib/server/owner-action';
import { actsPage, takeBack } from '$lib/brain/acts.server';
// Loads the tools, which is what lets an act be taken back.
import '$lib/tools/registry';
import type { RequestHandler } from './$types';

export const GET: RequestHandler = async (event) => {
  if (!(await isOwnerRequest(event))) throw error(403, 'Forbidden');
  return json(await actsPage(), { headers: { 'cache-control': 'no-store' } });
};

export const POST: RequestHandler = async (event) => {
  await requireOwnerAction(event);
  const body = (await event.request.json().catch(() => null)) as { op?: unknown; id?: unknown } | null;
  if (body?.op !== 'undo' || !Number.isSafeInteger(body.id)) return json({ error: 'That is not something this takes.' }, { status: 400 });
  try {
    const out = await takeBack(body.id as number);
    return out.ok ? json({ ok: true, message: out.said }) : json({ error: out.reason }, { status: 409 });
  } catch (err) {
    console.error('[brain] undo:', err instanceof Error ? err.message : err);
    return json({ error: 'It could not be taken back.' }, { status: 500 });
  }
};
